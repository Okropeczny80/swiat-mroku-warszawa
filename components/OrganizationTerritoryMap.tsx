"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import { supabase } from "@/lib/supabase";

type Territory = { id: string; name: string; geometry: GeoJSON.Polygon | GeoJSON.MultiPolygon; fill_color: string; border_color: string; note: string | null };
type Position = [number, number];

export default function OrganizationTerritoryMap({ organizationId, territories, onSaved }: { organizationId: string; territories: Territory[]; onSaved: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<maplibregl.Map | null>(null);
  const [ready, setReady] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [points, setPoints] = useState<Position[]>([]);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [fillColor, setFillColor] = useState("#913E46");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!host.current || map.current) return;
    const instance = new maplibregl.Map({
      container: host.current,
      style: "https://tiles.openfreemap.org/styles/dark",
      center: [21.0122, 52.2297],
      zoom: 10.7,
      attributionControl: { compact: true }
    });
    instance.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    instance.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: "metric" }), "bottom-right");
    instance.once("load", () => {
      const empty: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };
      instance.addSource("organization-territories", { type: "geojson", data: empty });
      instance.addLayer({ id: "organization-territories-fill", type: "fill", source: "organization-territories", paint: { "fill-color": ["get", "fill"], "fill-opacity": 0.22 } });
      instance.addLayer({ id: "organization-territories-line", type: "line", source: "organization-territories", paint: { "line-color": ["get", "border"], "line-width": 2.2, "line-opacity": 0.95 } });
      instance.addSource("organization-territory-draft", { type: "geojson", data: empty });
      instance.addLayer({ id: "organization-territory-draft-fill", type: "fill", source: "organization-territory-draft", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": fillColor, "fill-opacity": 0.28 } });
      instance.addLayer({ id: "organization-territory-draft-line", type: "line", source: "organization-territory-draft", paint: { "line-color": "#D2B27C", "line-width": 2.5, "line-dasharray": [2, 1] } });
      instance.addLayer({ id: "organization-territory-draft-points", type: "circle", source: "organization-territory-draft", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 5, "circle-color": "#D2B27C", "circle-stroke-color": "#171916", "circle-stroke-width": 1.5 } });
      setReady(true);
    });
    map.current = instance;
    return () => { instance.remove(); map.current = null; setReady(false); };
  }, []);

  useEffect(() => {
    if (!ready || !map.current) return;
    const features: GeoJSON.Feature[] = territories.map(t => ({
      type: "Feature", properties: { fill: t.fill_color, border: t.border_color, name: t.name },
      geometry: t.geometry
    }));
    const source = map.current.getSource("organization-territories") as maplibregl.GeoJSONSource | undefined;
    source?.setData({ type: "FeatureCollection", features });
  }, [ready, territories]);

  useEffect(() => {
    if (!ready || !map.current) return;
    const features: GeoJSON.Feature[] = points.map(coordinates => ({
      type: "Feature", properties: {}, geometry: { type: "Point", coordinates }
    }));
    if (points.length >= 2) features.push({
      type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: points }
    });
    if (points.length >= 3) {
      const ring = [...points, points[0]];
      features.push({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [ring] } });
    }
    const source = map.current.getSource("organization-territory-draft") as maplibregl.GeoJSONSource | undefined;
    source?.setData({ type: "FeatureCollection", features });
    try { map.current.setPaintProperty("organization-territory-draft-fill", "fill-color", fillColor); } catch {}
  }, [ready, points, fillColor]);

  const addPoint = useCallback((event: maplibregl.MapMouseEvent) => {
    if (!drawing) return;
    setPoints(current => [...current, [Number(event.lngLat.lng.toFixed(6)), Number(event.lngLat.lat.toFixed(6))]]);
  }, [drawing]);

  useEffect(() => {
    const instance = map.current;
    if (!ready || !instance) return;
    instance.getCanvas().style.cursor = drawing ? "crosshair" : "";
    if (drawing) instance.on("click", addPoint);
    return () => { instance.off("click", addPoint); instance.getCanvas().style.cursor = ""; };
  }, [ready, drawing, addPoint]);

  async function saveTerritory() {
    if (!supabase || points.length < 3 || !name.trim()) return;
    setSaving(true); setError("");
    const ring: Position[] = [...points, points[0]];
    const geometry: GeoJSON.Polygon = { type: "Polygon", coordinates: [ring] };
    const { error: saveError } = await supabase.from("organization_territories").insert({
      organization_id: organizationId, name: name.trim(), geometry,
      fill_color: fillColor, border_color: "#C58B82", note: note.trim() || null
    });
    setSaving(false);
    if (saveError) { setError("Nie udało się zapisać obszaru: " + saveError.message); return; }
    setPoints([]); setName(""); setNote(""); setDrawing(false); setError("");
    onSaved();
  }

  return <section className="organization-territory-editor">
    <div className="organization-territory-toolbar">
      <div><b>MAPA KONTROLI</b><small>Wybierz „RYSUJ OBSZAR”, a następnie zaznacz kolejne punkty granicy na mapie.</small></div>
      {!drawing ? <button type="button" onClick={() => { setPoints([]); setError(""); setDrawing(true); }}>RYSUJ OBSZAR</button> : <button type="button" className="active" onClick={() => setDrawing(false)}>ZAKOŃCZ RYSOWANIE</button>}
    </div>
    <div ref={host} className="organization-territory-map" />
    {drawing && <div className="organization-draw-status"><span>{points.length} PUNKTÓW GRANICY</span><button type="button" onClick={() => setPoints(current => current.slice(0, -1))} disabled={!points.length}>COFNIJ PUNKT</button><button type="button" onClick={() => { setPoints([]); setDrawing(false); }}>ANULUJ</button></div>}
    {points.length >= 3 && <div className="organization-territory-form">
      <label>NAZWA OBSZARU<input value={name} onChange={e => setName(e.target.value)} placeholder="np. Teren wpływów, rewir, dzielnica…" /></label>
      <label>KOLOR OBSZARU<input type="color" value={fillColor} onChange={e => setFillColor(e.target.value)} /></label>
      <label className="wide">OPIS / UWAGI<textarea rows={2} value={note} onChange={e => setNote(e.target.value)} placeholder="Charakter kontroli, granice, źródła informacji…" /></label>
      <button type="button" disabled={saving || !name.trim()} onClick={() => void saveTerritory()}>{saving ? "ZAPISYWANIE…" : "ZAPISZ OBSZAR"}</button>
    </div>}
    {error && <p className="organization-territory-error">{error}</p>}
    <small className="organization-map-footnote">Granice są zapisywane jako GeoJSON. Każda organizacja może mieć wiele niezależnych obszarów.</small>
  </section>;
}
