"use client";

import { LocateFixed, Minus, Plus } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { audio } from "../../engine/audio";
import type { PreviewLocale } from "./copy";

export type BarrioId = "carmen" | "turia" | "ruzafa" | "ciutat";

export interface ValenciaBarrioPin {
  id: BarrioId;
  name: Record<PreviewLocale, string>;
  dogs: number;
  lat: number;
  lng: number;
  labelSide: "left" | "right";
  hasMia?: boolean;
}

export const VALENCIA_CENTER = { lat: 39.4675, lng: -0.367 } as const;
export const VALENCIA_GMAPS_CENTER = { lat: 39.4685, lng: -0.369 } as const;

export const VALENCIA_PINS: readonly ValenciaBarrioPin[] = [
  {
    id: "carmen",
    name: { en: "El Carmen", es: "El Carmen", val: "El Carme" },
    dogs: 10,
    lat: 39.4789,
    lng: -0.3813,
    labelSide: "left",
  },
  {
    id: "turia",
    name: { en: "Jardín del Turia", es: "Jardín del Turia", val: "Jardí del Túria" },
    dogs: 13,
    lat: 39.4735,
    lng: -0.3685,
    labelSide: "right",
  },
  {
    id: "ruzafa",
    name: { en: "Ruzafa", es: "Ruzafa", val: "Russafa" },
    dogs: 12,
    lat: 39.4619,
    lng: -0.3736,
    labelSide: "left",
  },
  {
    id: "ciutat",
    name: { en: "Ciutat de les Arts", es: "Ciudad de las Artes", val: "Ciutat de les Arts" },
    dogs: 8,
    lat: 39.4549,
    lng: -0.3505,
    labelSide: "left",
    hasMia: true,
  },
];

const TILE_SIZE = 256;
const MIN_ZOOM = 13;
const MAX_ZOOM = 15;

// Clamp panning cleanly inside Greater Valencia
const BOUNDS = {
  minLat: 39.438,
  maxLat: 39.498,
  minLng: -0.415,
  maxLng: -0.32,
};

function clampVal(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function project(lat: number, lng: number, zoom: number): { x: number; y: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const x = ((lng + 180) / 360) * scale;
  const sinLat = Math.sin((lat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + sinLat) / (1 - sinLat)) / (4 * Math.PI)) * scale;
  return { x, y };
}

function unproject(x: number, y: number, zoom: number): { lat: number; lng: number } {
  const scale = TILE_SIZE * Math.pow(2, zoom);
  const lng = (x / scale) * 360 - 180;
  const n = Math.PI - (2 * Math.PI * y) / scale;
  const lat = (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
  return { lat, lng };
}

/* ------------------------------------------------------------------ Google Maps Loader */

interface GoogleMapsGlobal {
  maps?: {
    Map: new (
      el: HTMLElement,
      opts: {
        center: { lat: number; lng: number };
        zoom: number;
        disableDefaultUI?: boolean;
        zoomControl?: boolean;
        mapTypeControl?: boolean;
        streetViewControl?: boolean;
        fullscreenControl?: boolean;
        gestureHandling?: string;
      },
    ) => {
      panTo: (pos: { lat: number; lng: number }) => void;
      setZoom: (z: number) => void;
    };
    Marker: new (opts: {
      position: { lat: number; lng: number };
      map: unknown;
      title?: string;
      icon?: { url: string; scaledSize?: unknown; anchor?: unknown };
      zIndex?: number;
    }) => {
      addListener: (event: string, cb: () => void) => void;
      setIcon: (icon: { url: string; scaledSize?: unknown; anchor?: unknown }) => void;
      setTitle?: (title: string) => void;
      setOpacity: (opacity: number) => void;
      setZIndex: (z: number) => void;
      setMap: (map: unknown) => void;
    };
    Size: new (w: number, h: number) => unknown;
    Point: new (x: number, y: number) => unknown;
  };
}

let googleMapsPromise: Promise<GoogleMapsGlobal["maps"]> | null = null;

function loadGoogleMaps(apiKey: string): Promise<GoogleMapsGlobal["maps"]> {
  if (typeof window === "undefined") return Promise.reject(new Error("SSR"));
  const g = (window as unknown as { google?: GoogleMapsGlobal }).google;
  if (g?.maps) return Promise.resolve(g.maps);
  if (googleMapsPromise) return googleMapsPromise;

  googleMapsPromise = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly`;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      const loaded = (window as unknown as { google?: GoogleMapsGlobal }).google?.maps;
      if (loaded) resolve(loaded);
      else reject(new Error("Google Maps unavailable"));
    };
    script.onerror = () => reject(new Error("Google Maps failed to load"));
    document.head.appendChild(script);
  });

  return googleMapsPromise;
}

function makeSvgPawMarkerUrl(color: string, active: boolean): string {
  const stroke = active ? "#ffffff" : "#f8fafc";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="38" height="46" viewBox="0 0 38 46">
    <path d="M19 44C19 44 35 28.5 35 17C35 8.16 27.84 1 19 1C10.16 1 3 8.16 3 17C3 28.5 19 44 19 44Z" fill="${color}" stroke="${stroke}" stroke-width="2.5"/>
    <circle cx="19" cy="19.5" r="4.3" fill="#fff"/>
    <circle cx="13.2" cy="14" r="2.2" fill="#fff"/>
    <circle cx="17.2" cy="11.2" r="2.2" fill="#fff"/>
    <circle cx="21.4" cy="11.2" r="2.2" fill="#fff"/>
    <circle cx="25.2" cy="14" r="2.2" fill="#fff"/>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

/* ---------------------------------------------------------- Offline Valencia Street Canvas */

const TURIA_PARK_PATH: readonly [number, number][] = [
  [39.4775, -0.405],
  [39.4804, -0.391],
  [39.4814, -0.381],
  [39.4792, -0.3735],
  [39.4754, -0.369],
  [39.4712, -0.366],
  [39.4662, -0.3622],
  [39.4614, -0.3585],
  [39.4566, -0.3526],
  [39.4535, -0.3465],
  [39.4518, -0.338],
];

const VALENCIA_ARTERIALS: readonly (readonly [number, number][])[] = [
  // Gran Vía Marqués del Túria -> Fernando el Católico
  [
    [39.477, -0.387],
    [39.4705, -0.3835],
    [39.4655, -0.3765],
    [39.4652, -0.368],
    [39.4682, -0.361],
  ],
  // Calle Colón -> Xàtiva -> Guillém de Castro
  [
    [39.4775, -0.382],
    [39.4718, -0.3812],
    [39.4673, -0.3774],
    [39.4697, -0.3714],
    [39.4728, -0.3672],
  ],
  // Av. Reino de Valencia -> Ciutat de les Arts
  [
    [39.4694, -0.373],
    [39.4638, -0.3695],
    [39.4586, -0.3615],
    [39.4554, -0.352],
  ],
  // Av. Peris y Valero
  [
    [39.458, -0.384],
    [39.4596, -0.373],
    [39.4622, -0.3645],
    [39.4652, -0.356],
  ],
  // Av. del Puerto
  [
    [39.4685, -0.364],
    [39.4648, -0.3525],
    [39.4615, -0.3405],
  ],
  // Blasco Ibáñez
  [
    [39.4784, -0.3635],
    [39.4754, -0.3525],
    [39.4725, -0.3405],
  ],
];

function drawOfflineValenciaCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  center: { lat: number; lng: number },
  zoom: number,
) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const targetW = Math.max(1, Math.round(width * dpr));
  const targetH = Math.max(1, Math.round(height * dpr));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const cPx = project(center.lat, center.lng, zoom);
  const toScreen = (lat: number, lng: number) => {
    const p = project(lat, lng, zoom);
    return { x: width / 2 + (p.x - cPx.x), y: height / 2 + (p.y - cPx.y) };
  };

  // Warm Voyager land tint
  ctx.fillStyle = "#f4f1ea";
  ctx.fillRect(0, 0, width, height);

  // Subtle Mediterranean sea east of Valencia
  const coastTop = toScreen(39.495, -0.326);
  const coastBot = toScreen(39.44, -0.322);
  ctx.fillStyle = "#c8e6f5";
  ctx.beginPath();
  ctx.moveTo(coastTop.x, 0);
  ctx.lineTo(width + 40, 0);
  ctx.lineTo(width + 40, height + 40);
  ctx.lineTo(coastBot.x, height + 40);
  ctx.closePath();
  ctx.fill();

  // Subtle city street block grid
  ctx.strokeStyle = "#e6e0d3";
  ctx.lineWidth = 1;
  const gridStepLat = 0.0022;
  const gridStepLng = 0.0028;
  for (let lat = 39.44; lat <= 39.5; lat += gridStepLat) {
    const a = toScreen(lat, -0.41);
    const b = toScreen(lat, -0.325);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (let lng = -0.41; lng <= -0.325; lng += gridStepLng) {
    const a = toScreen(39.5, lng);
    const b = toScreen(39.44, lng);
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  // Jardín del Turia iconic green riverbed curve
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const riverWidth = 16 * Math.pow(2, zoom - 13);
  ctx.strokeStyle = "#a7dfae";
  ctx.lineWidth = riverWidth;
  ctx.beginPath();
  TURIA_PARK_PATH.forEach(([lat, lng], idx) => {
    const p = toScreen(lat, lng);
    if (idx === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  ctx.stroke();

  // Inner park path highlight
  ctx.strokeStyle = "#c7eed0";
  ctx.lineWidth = riverWidth * 0.42;
  ctx.stroke();
  ctx.restore();

  // Ciutat de les Arts reflecting pools
  const arts = toScreen(39.4549, -0.3505);
  ctx.fillStyle = "#7dd3fc";
  ctx.beginPath();
  ctx.ellipse(arts.x, arts.y, 18 * Math.pow(2, zoom - 13), 7 * Math.pow(2, zoom - 13), 0.35, 0, Math.PI * 2);
  ctx.fill();

  // Major Valencia avenues
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const road of VALENCIA_ARTERIALS) {
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3.2 * Math.pow(2, zoom - 13);
    ctx.beginPath();
    road.forEach(([lat, lng], idx) => {
      const p = toScreen(lat, lng);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();

    ctx.strokeStyle = "#f9d696";
    ctx.lineWidth = 1.6 * Math.pow(2, zoom - 13);
    ctx.stroke();
  }
  ctx.restore();
}

/* ------------------------------------------------------------------- Component */

export interface ValenciaMapProps {
  selectedZone: "all" | BarrioId;
  locale: PreviewLocale;
  miaPinLabel: string;
  ariaLabel: string;
  onSelectZone: (zone: "all" | BarrioId) => void;
}

export function ValenciaMap({
  selectedZone,
  locale,
  miaPinLabel,
  ariaLabel,
  onSelectZone,
}: ValenciaMapProps) {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() || "";
  const [gmapsReady, setGmapsReady] = useState(false);
  const [gmapsFailed, setGmapsFailed] = useState(false);
  const useGoogleMode = Boolean(apiKey) && !gmapsFailed;

  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gmapsHostRef = useRef<HTMLDivElement>(null);
  const gmapsInstanceRef = useRef<InstanceType<NonNullable<GoogleMapsGlobal["maps"]>["Map"]> | null>(null);
  const gmapsMarkersRef = useRef<
    Map<BarrioId, InstanceType<NonNullable<GoogleMapsGlobal["maps"]>["Marker"]>>
  >(new Map());
  const onSelectZoneRef = useRef(onSelectZone);
  useEffect(() => {
    onSelectZoneRef.current = onSelectZone;
  }, [onSelectZone]);

  const [size, setSize] = useState({ w: 560, h: 228 });
  const [center, setCenter] = useState<{ lat: number; lng: number }>(VALENCIA_CENTER);
  const [zoom, setZoom] = useState<number>(MIN_ZOOM);
  const [loadedTiles, setLoadedTiles] = useState<Record<string, boolean>>({});
  const [dragging, setDragging] = useState(false);
  const pinRefs = useRef(new Map<BarrioId, HTMLButtonElement>());

  // Each barrio label sits on the side of its pin that has room for its measured width; when
  // neither side has, it slides along until it is fully inside the map (never clipped by the edge).
  useLayoutEffect(() => {
    const host = viewportRef.current;
    const mapW = host?.clientWidth ?? 0;
    if (!host || mapW <= 0) return;
    // The zoom / recenter buttons take the top-right corner: labels beside them stop short of them.
    const controls = host.querySelector<HTMLElement>(".ch9-map-controls");
    const controlsLeft = controls ? controls.offsetLeft - 4 : mapW;
    const controlsBottom = controls ? controls.offsetTop + controls.offsetHeight + 4 : 0;
    for (const pin of VALENCIA_PINS) {
      const button = pinRefs.current.get(pin.id);
      const pill = button?.querySelector<HTMLElement>(".ch9-geo-pin-pill");
      if (!button || !pill) continue;
      const w = pill.offsetWidth;
      const bw = button.offsetWidth;
      // The button's left edge on the map (it is drawn 10px left of its anchor point).
      const x0 = parseFloat(button.style.left) - 10;
      const pillTop = parseFloat(button.style.top) - 23 + pill.offsetTop;
      const limit = pillTop < controlsBottom ? Math.min(mapW, controlsLeft) : mapW;
      const right = 22;
      const left = bw - 22 - w;
      const fits = (l: number) => x0 + l >= 4 && x0 + l + w <= limit - 4;
      const preferred = pin.labelSide === "left" ? left : right;
      const other = pin.labelSide === "left" ? right : left;
      // Neither side has room: the label hangs centred under its pin instead of covering it.
      const below = !fits(preferred) && !fits(other);
      const belowLimit = pillTop + 26 < controlsBottom ? Math.min(mapW, controlsLeft) : mapW;
      const chosen = fits(preferred)
        ? preferred
        : fits(other)
          ? other
          : Math.max(Math.min(bw / 2 - w / 2, belowLimit - 4 - w - x0), 4 - x0);
      const next = `${Math.round(chosen)}px`;
      if (pill.style.left !== next) pill.style.left = next;
      const nextTop = below ? "26px" : "";
      if (pill.style.top !== nextTop) pill.style.top = nextTop;
      if (pill.style.right !== "auto") pill.style.right = "auto";
    }
  });
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startCenterPx: { x: number; y: number };
    moved: boolean;
  } | null>(null);

  // Measure viewport cleanly via ResizeObserver
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Sync map view smoothly whenever barrio filter pill changes
  const prevZoneRef = useRef<"all" | BarrioId>(selectedZone);
  useEffect(() => {
    if (prevZoneRef.current === selectedZone) return;
    prevZoneRef.current = selectedZone;
    const pin = selectedZone === "all" ? null : VALENCIA_PINS.find((p) => p.id === selectedZone);
    if (useGoogleMode && gmapsInstanceRef.current) {
      if (pin) {
        gmapsInstanceRef.current.panTo({ lat: pin.lat, lng: pin.lng });
        gmapsInstanceRef.current.setZoom(14);
      } else {
        gmapsInstanceRef.current.panTo(VALENCIA_GMAPS_CENTER);
        gmapsInstanceRef.current.setZoom(13);
      }
      return;
    }
    const nextCenter = pin ? { lat: pin.lat, lng: pin.lng } : VALENCIA_CENTER;
    const nextZoom = pin ? 14 : MIN_ZOOM;
    const id = window.requestAnimationFrame(() => {
      setCenter(nextCenter);
      setZoom(nextZoom);
    });
    return () => window.cancelAnimationFrame(id);
  }, [selectedZone, useGoogleMode]);

  // Mode A: Live Google Maps JS API initialization
  useEffect(() => {
    if (!useGoogleMode || !apiKey || !gmapsHostRef.current) return;
    let cancelled = false;
    const markers = gmapsMarkersRef.current;
    const win = window as unknown as { gm_authFailure?: () => void };
    const prevAuthFailure = win.gm_authFailure;
    win.gm_authFailure = () => {
      if (!cancelled) setGmapsFailed(true);
    };

    void loadGoogleMaps(apiKey)
      .then((maps) => {
        if (cancelled || !maps || !gmapsHostRef.current) return;
        const map = new maps.Map(gmapsHostRef.current, {
          center: VALENCIA_GMAPS_CENTER,
          zoom: 13,
          disableDefaultUI: true,
          zoomControl: true,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          gestureHandling: "greedy",
        });
        gmapsInstanceRef.current = map;

        for (const pin of VALENCIA_PINS) {
          const marker = new maps.Marker({
            position: { lat: pin.lat, lng: pin.lng },
            map,
            title: `${pin.name.en} (${pin.dogs})`,
            icon: {
              url: makeSvgPawMarkerUrl(pin.hasMia ? "#ea580c" : "#0f766e", false),
              scaledSize: new maps.Size(34, 42),
              anchor: new maps.Point(17, 41),
            },
            zIndex: pin.hasMia ? 20 : 10,
          });
          marker.addListener("click", () => {
            audio.sfx.pop();
            onSelectZoneRef.current(pin.id);
          });
          markers.set(pin.id, marker);
        }
        setGmapsReady(true);
      })
      .catch(() => {
        if (!cancelled) setGmapsFailed(true);
      });

    return () => {
      cancelled = true;
      win.gm_authFailure = prevAuthFailure;
      for (const m of markers.values()) m.setMap(null);
      markers.clear();
      gmapsInstanceRef.current = null;
      setGmapsReady(false);
    };
  }, [apiKey, useGoogleMode]);

  // Keep Google Maps marker titles synced with locale without rebuilding the map
  useEffect(() => {
    if (!gmapsReady) return;
    for (const pin of VALENCIA_PINS) {
      gmapsMarkersRef.current.get(pin.id)?.setTitle?.(`${pin.name[locale]} (${pin.dogs})`);
    }
  }, [gmapsReady, locale]);

  // Update Google Maps marker styling on selection change
  useEffect(() => {
    if (!gmapsReady) return;
    const maps = (window as unknown as { google?: GoogleMapsGlobal }).google?.maps;
    if (!maps) return;
    for (const pin of VALENCIA_PINS) {
      const marker = gmapsMarkersRef.current.get(pin.id);
      if (!marker) continue;
      const isSelected = selectedZone === pin.id;
      const isActive = selectedZone === "all" || isSelected;
      const w = isSelected ? 40 : 32;
      const h = isSelected ? 48 : 39;
      marker.setIcon({
        url: makeSvgPawMarkerUrl(pin.hasMia ? "#ea580c" : "#0f766e", isSelected),
        scaledSize: new maps.Size(w, h),
        anchor: new maps.Point(w / 2, h - 1),
      });
      marker.setOpacity(isActive ? 1 : 0.42);
      marker.setZIndex(isSelected ? 40 : pin.hasMia ? 20 : 10);
    }
  }, [gmapsReady, selectedZone]);

  // Draw crisp offline Valencia street-grid canvas underneath CartoDB tiles
  useEffect(() => {
    if (useGoogleMode && gmapsReady) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    drawOfflineValenciaCanvas(canvas, size.w, size.h, center, zoom);
  }, [size, center, zoom, useGoogleMode, gmapsReady]);

  // Compute visible Esri World Street Map tiles for Web-Mercator viewport (zero API key, zero watermarks)
  const { centerPx, tiles } = useMemo(() => {
    const cPx = project(center.lat, center.lng, zoom);
    const leftPx = cPx.x - size.w / 2;
    const topPx = cPx.y - size.h / 2;
    const minTileX = Math.floor(leftPx / TILE_SIZE);
    const maxTileX = Math.floor((leftPx + size.w) / TILE_SIZE);
    const minTileY = Math.floor(topPx / TILE_SIZE);
    const maxTileY = Math.floor((topPx + size.h) / TILE_SIZE);
    const maxIndex = Math.pow(2, zoom) - 1;

    const list: { key: string; url: string; left: number; top: number }[] = [];
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      if (ty < 0 || ty > maxIndex) continue;
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        const wrapX = ((tx % (maxIndex + 1)) + (maxIndex + 1)) % (maxIndex + 1);
        const key = `${zoom}/${wrapX}/${ty}`;
        list.push({
          key,
          url: `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${zoom}/${ty}/${wrapX}`,
          left: Math.round(tx * TILE_SIZE - leftPx),
          top: Math.round(ty * TILE_SIZE - topPx),
        });
      }
    }
    return { centerPx: cPx, tiles: list };
  }, [center, zoom, size]);

  // Interactive pan handlers for zero-key slippy map
  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if ((e.target as HTMLElement).closest("button")) return;
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startCenterPx: project(center.lat, center.lng, zoom),
        moved: false,
      };
      setDragging(true);
    },
    [center, zoom],
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (Math.hypot(dx, dy) > 3) drag.moved = true;
      const next = unproject(drag.startCenterPx.x - dx, drag.startCenterPx.y - dy, zoom);
      setCenter({
        lat: clampVal(next.lat, BOUNDS.minLat, BOUNDS.maxLat),
        lng: clampVal(next.lng, BOUNDS.minLng, BOUNDS.maxLng),
      });
    },
    [zoom],
  );

  const handlePointerUp = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
      setDragging(false);
    }
  }, []);

  const stepZoom = (delta: number) => {
    audio.sfx.tick();
    setZoom((z) => clampVal(z + delta, MIN_ZOOM, MAX_ZOOM));
  };

  const resetView = () => {
    audio.sfx.tick();
    setCenter(VALENCIA_CENTER);
    setZoom(MIN_ZOOM);
    onSelectZone("all");
  };

  return (
    <div
      ref={viewportRef}
      className={`ch9-map-viewport ${dragging ? "dragging" : ""}`}
      role="region"
      aria-label={ariaLabel}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={!useGoogleMode || !gmapsReady ? handlePointerDown : undefined}
      onPointerMove={!useGoogleMode || !gmapsReady ? handlePointerMove : undefined}
      onPointerUp={!useGoogleMode || !gmapsReady ? handlePointerUp : undefined}
      onPointerCancel={!useGoogleMode || !gmapsReady ? handlePointerUp : undefined}
    >
      {useGoogleMode && <div ref={gmapsHostRef} className={`ch9-gmaps-host ${gmapsReady ? "ready" : ""}`} />}

      {(!useGoogleMode || !gmapsReady) && (
        <>
          <canvas ref={canvasRef} className="ch9-map-offline-canvas" aria-hidden />

          <div className="ch9-map-tiles" aria-hidden>
            {tiles.map((tile) => (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                key={tile.key}
                src={tile.url}
                alt=""
                draggable={false}
                width={TILE_SIZE}
                height={TILE_SIZE}
                className={`ch9-map-tile ${loadedTiles[tile.key] ? "loaded" : ""}`}
                style={{ transform: `translate3d(${tile.left}px, ${tile.top}px, 0)` }}
                onLoad={() => setLoadedTiles((prev) => (prev[tile.key] ? prev : { ...prev, [tile.key]: true }))}
              />
            ))}
          </div>

          {/* Exact Web-Mercator Valencia barrio pins */}
          <div className="ch9-map-pins-layer">
            {VALENCIA_PINS.map((pin) => {
              const pt = project(pin.lat, pin.lng, zoom);
              const px = size.w / 2 + (pt.x - centerPx.x);
              const py = size.h / 2 + (pt.y - centerPx.y);
              const isSelected = selectedZone === pin.id;
              const isActive = selectedZone === "all" || isSelected;
              // Flip the label to the side with room so it is never clipped by the map edge.
              const labelRoom = pin.name[locale].length * 7 + (pin.hasMia ? 96 : 52);
              const side =
                pin.labelSide === "left" && px - labelRoom < 4
                  ? "right"
                  : pin.labelSide === "right" && px + labelRoom > size.w - 4
                    ? "left"
                    : pin.labelSide;
              return (
                <button
                  key={pin.id}
                  ref={(el) => {
                    if (el) pinRefs.current.set(pin.id, el);
                    else pinRefs.current.delete(pin.id);
                  }}
                  type="button"
                  aria-pressed={isSelected}
                  className={`ch9-geo-pin side-${side} ${isActive ? "active" : "dim"} ${isSelected ? "selected" : ""} ${pin.hasMia ? "mia" : ""}`}
                  style={{ left: `${px}px`, top: `${py}px` }}
                  onMouseDown={(e) => e.preventDefault()}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (e.detail > 0) e.currentTarget.blur();
                    audio.sfx.pop();
                    onSelectZone(selectedZone === pin.id ? "all" : pin.id);
                  }}
                >
                  <span className="ch9-geo-pin-marker" aria-hidden>
                    <svg width="20" height="24" viewBox="0 0 24 29" fill="none">
                      <path
                        d="M12 28C12 28 22.5 18 22.5 11C22.5 5.2 17.8 0.5 12 0.5C6.2 0.5 1.5 5.2 1.5 11C1.5 18 12 28 12 28Z"
                        fill="currentColor"
                        stroke="#ffffff"
                        strokeWidth="1.8"
                      />
                      <circle cx="12" cy="12.5" r="2.7" fill="#ffffff" />
                      <circle cx="8.4" cy="9" r="1.35" fill="#ffffff" />
                      <circle cx="10.8" cy="7.2" r="1.35" fill="#ffffff" />
                      <circle cx="13.4" cy="7.2" r="1.35" fill="#ffffff" />
                      <circle cx="15.7" cy="9" r="1.35" fill="#ffffff" />
                    </svg>
                  </span>
                  <span className="ch9-geo-pin-pill">
                    <strong>{pin.name[locale]}</strong>
                    <span className="ch9-geo-pin-count">{pin.dogs}</span>
                    {pin.hasMia && isSelected && <span className="ch9-geo-pin-mia">★ {miaPinLabel}</span>}
                    {pin.hasMia && !isSelected && <span className="ch9-geo-pin-mia-mini">★ Mia</span>}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Crisp zoom & recenter controls */}
          <div
            className="ch9-map-controls"
            role="group"
            aria-label={
              locale === "val"
                ? "Controls de zoom del mapa"
                : locale === "es"
                  ? "Controles de zoom del mapa"
                  : "Map zoom controls"
            }
          >
            <button
              type="button"
              title={locale === "val" ? "Apropar" : locale === "es" ? "Acercar" : "Zoom in"}
              aria-label={locale === "val" ? "Apropar" : locale === "es" ? "Acercar" : "Zoom in"}
              disabled={zoom >= MAX_ZOOM}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                stepZoom(1);
              }}
            >
              <Plus size={12} aria-hidden />
            </button>
            <button
              type="button"
              title={locale === "val" ? "Allunyar" : locale === "es" ? "Alejar" : "Zoom out"}
              aria-label={locale === "val" ? "Allunyar" : locale === "es" ? "Alejar" : "Zoom out"}
              disabled={zoom <= MIN_ZOOM}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                stepZoom(-1);
              }}
            >
              <Minus size={12} aria-hidden />
            </button>
            <button
              type="button"
              title={locale === "val" ? "Centrar València" : locale === "es" ? "Centrar Valencia" : "Recenter Valencia"}
              aria-label={locale === "val" ? "Centrar València" : locale === "es" ? "Centrar Valencia" : "Recenter Valencia"}
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                resetView();
              }}
            >
              <LocateFixed size={11} aria-hidden />
            </button>
          </div>

          <span className="ch9-map-attrib">© Esri · OpenStreetMap contributors</span>
        </>
      )}
    </div>
  );
}
