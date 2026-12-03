"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";

type OrgType = { id: string; name: string; sort_order: number };
type Organization = {
  id: string; organization_type_id: string | null; name: string; full_name: string | null;
  abbreviation: string | null; status: string; founded_on: string | null; operating_area: string | null;
  emblem_path: string | null; description: string | null; history: string | null;
  official_goals: string | null; methods: string | null; gm_notes: string | null;
  hierarchy_enabled: boolean; organization_types?: { name: string } | null;
};
type Character = { id: string; display_name: string };
type Location = { id: string; name: string; district: string | null; address: string | null };
type Membership = { id: string; character_id: string; role_title: string | null; membership_status: string; note: string | null; joined_on: string | null; left_on: string | null; characters?: { display_name: string } | null };
type OrgRelation = { id: string; parent_organization_id: string; child_organization_id: string; relation_type: string; relation_label: string | null; note: string | null; parent?: { name: string } | null; child?: { name: string } | null };
type OrgLocation = { id: string; location_id: string; location_role: string; note: string | null; locations?: Location | null };
type Territory = { id: string; name: string; fill_color: string; border_color: string; note: string | null; geometry: any };
const blank = {
  name: "", full_name: "", abbreviation: "", organization_type_id: "", status: "active",
  founded_on: "", operating_area: "", emblem_path: "", description: "", history: "",
  official_goals: "", methods: "", gm_notes: "", hierarchy_enabled: false
};

const statusLabel: Record<string, string> = { active: "Aktywna", inactive: "Nieaktywna", archived: "Archiwalna", dissolved: "Rozwiązana", unknown: "Nieustalona" };

export default function OrganizationModule({ session, onMessage }: { session: any; onMessage: (message: string) => void }) {
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [types, setTypes] = useState<OrgType[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tab, setTab] = useState<"overview" | "structure" | "members" | "locations" | "territories">("overview");
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [editor, setEditor] = useState(false);
  const [form, setForm] = useState<any>(blank);
  const [saving, setSaving] = useState(false);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [relations, setRelations] = useState<OrgRelation[]>([]);
  const [orgLocations, setOrgLocations] = useState<OrgLocation[]>([]);
  const [territories, setTerritories] = useState<Territory[]>([]);
  const [memberForm, setMemberForm] = useState({ character_id: "", role_title: "", membership_status: "active", joined_on: "", note: "" });
  const [relationForm, setRelationForm] = useState({ child_organization_id: "", relation_type: "subordinate", relation_label: "Jednostka podległa", note: "" });
  const [locationForm, setLocationForm] = useState({ location_id: "", location_role: "headquarters", note: "" });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    const [orgRes, typeRes, charRes, locRes] = await Promise.all([
      supabase.from("organizations").select("*,organization_types(name)").is("deleted_at", null).order("name"),
      supabase.from("organization_types").select("id,name,sort_order").is("deleted_at", null).order("sort_order"),
      supabase.from("characters").select("id,display_name").is("deleted_at", null).order("display_name"),
      supabase.from("locations").select("id,name,district,address").is("deleted_at", null).order("name")
    ]);
    const error = orgRes.error || typeRes.error || charRes.error || locRes.error;
    if (error) { onMessage("Nie udało się wczytać rejestru organizacji: " + error.message); return; }
    const rows = (orgRes.data || []) as unknown as Organization[];
    setOrganizations(rows);
    setTypes(typeRes.data || []);
    setCharacters(charRes.data || []);
    setLocations(locRes.data || []);
    setSelectedId(current => current && rows.some(o => o.id === current) ? current : current === null ? null : rows[0]?.id || null);
  }, [onMessage]);

  useEffect(() => { void load(); }, [load]);

  const selected = organizations.find(o => o.id === selectedId) || null;

  const loadDetails = useCallback(async (id: string) => {
    if (!supabase) return;
    const [memberRes, relationRes, locationRes, territoryRes] = await Promise.all([
      supabase.from("organization_memberships").select("id,character_id,role_title,membership_status,note,joined_on,left_on,characters(display_name)").eq("organization_id", id).is("deleted_at", null).order("created_at"),
      supabase.from("organization_relations").select("id,parent_organization_id,child_organization_id,relation_type,relation_label,note,parent:organizations!organization_relations_parent_organization_id_fkey(name),child:organizations!organization_relations_child_organization_id_fkey(name)").or("parent_organization_id.eq." + id + ",child_organization_id.eq." + id).is("deleted_at", null).order("created_at"),
      supabase.from("organization_locations").select("id,location_id,location_role,note,locations(id,name,district,address)").eq("organization_id", id).is("deleted_at", null).order("created_at"),
      supabase.from("organization_territories").select("id,name,fill_color,border_color,note,geometry").eq("organization_id", id).is("deleted_at", null).order("name")
    ]);
    const error = memberRes.error || relationRes.error || locationRes.error || territoryRes.error;
    if (error) { onMessage("Nie udało się wczytać szczegółów organizacji: " + error.message); return; }
    setMemberships((memberRes.data || []) as unknown as Membership[]);
    setRelations((relationRes.data || []) as unknown as OrgRelation[]);
    setOrgLocations((locationRes.data || []) as unknown as OrgLocation[]);
    setTerritories((territoryRes.data || []) as unknown as Territory[]);
  }, [onMessage]);

  useEffect(() => {
    if (selectedId) void loadDetails(selectedId);
    else { setMemberships([]); setRelations([]); setOrgLocations([]); setTerritories([]); }
  }, [selectedId, loadDetails]);

  const filtered = useMemo(() => organizations.filter(o => {
    const haystack = [o.name, o.full_name, o.abbreviation, o.operating_area, o.organization_types?.name].filter(Boolean).join(" ").toLocaleLowerCase("pl");
    return haystack.includes(query.toLocaleLowerCase("pl")) && (!typeFilter || o.organization_type_id === typeFilter);
  }), [organizations, query, typeFilter]);

  function startNew() { setForm({ ...blank, organization_type_id: types[0]?.id || "" }); setEditor(true); }
  function startEdit() {
    if (!selected) return;
    setForm({ ...selected, founded_on: selected.founded_on || "", organization_type_id: selected.organization_type_id || "" });
    setEditor(true);
  }

  async function saveOrganization(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setSaving(true);
    const payload = { ...form, organization_type_id: form.organization_type_id || null, founded_on: form.founded_on || null, full_name: form.full_name || null, abbreviation: form.abbreviation || null, operating_area: form.operating_area || null, emblem_path: form.emblem_path || null };
    delete payload.id; delete payload.organization_types; delete payload.created_at; delete payload.updated_at; delete payload.created_by; delete payload.updated_by; delete payload.deleted_at; delete payload.deleted_by; delete payload.deletion_reason;
    const result = form.id
      ? await supabase.from("organizations").update(payload).eq("id", form.id).select("id").single()
      : await supabase.from("organizations").insert(payload).select("id").single();
    setSaving(false);
    if (result.error) { onMessage("Nie udało się zapisać organizacji: " + result.error.message); return; }
    setEditor(false);
    onMessage(form.id ? "Zapisano kartę organizacji." : "Dodano organizację do rejestru.");
    await load();
    if (result.data?.id) setSelectedId(result.data.id);
  }

  async function archiveOrganization() {
    if (!supabase || !selected || !window.confirm("Przenieść organizację do archiwum? Powiązania i dane pozostaną zachowane.")) return;
    const { error } = await supabase.from("organizations").update({ deleted_at: new Date().toISOString(), deleted_by: session.user.id, deletion_reason: "Przeniesiono do archiwum z modułu organizacji" }).eq("id", selected.id);
    if (error) { onMessage("Nie udało się zarchiwizować organizacji: " + error.message); return; }
    setSelectedId(null); onMessage("Organizację przeniesiono do archiwum."); await load();
  }

  async function addMember(e: React.FormEvent) {
    e.preventDefault(); if (!supabase || !selected || !memberForm.character_id) return;
    setBusy(true);
    const { error } = await supabase.from("organization_memberships").insert({ organization_id: selected.id, ...memberForm, joined_on: memberForm.joined_on || null, note: memberForm.note || null, role_title: memberForm.role_title || null });
    setBusy(false);
    if (error) { onMessage("Nie udało się dodać członka: " + error.message); return; }
    setMemberForm({ character_id: "", role_title: "", membership_status: "active", joined_on: "", note: "" });
    onMessage("Dodano członka organizacji."); await loadDetails(selected.id);
  }

  async function endMembership(m: Membership) {
    if (!supabase || !selected || !window.confirm("Zakończyć tę przynależność?")) return;
    const { error } = await supabase.from("organization_memberships").update({ membership_status: "former", left_on: new Date().toISOString().slice(0, 10), updated_by: session.user.id }).eq("id", m.id);
    if (error) onMessage("Nie udało się zmienić statusu członkostwa: " + error.message);
    else { onMessage("Zakończono przynależność."); await loadDetails(selected.id); }
  }

  async function addRelation(e: React.FormEvent) {
    e.preventDefault(); if (!supabase || !selected || !relationForm.child_organization_id) return;
    setBusy(true);
    const { error } = await supabase.from("organization_relations").insert({ parent_organization_id: selected.id, ...relationForm, note: relationForm.note || null });
    setBusy(false);
    if (error) { onMessage("Nie udało się dodać jednostki podrzędnej: " + error.message); return; }
    setRelationForm({ child_organization_id: "", relation_type: "subordinate", relation_label: "Jednostka podległa", note: "" });
    onMessage("Dodano relację organizacyjną."); await loadDetails(selected.id);
  }

  async function addLocation(e: React.FormEvent) {
    e.preventDefault(); if (!supabase || !selected || !locationForm.location_id) return;
    setBusy(true);
    const { error } = await supabase.from("organization_locations").insert({ organization_id: selected.id, ...locationForm, note: locationForm.note || null });
    setBusy(false);
    if (error) { onMessage("Nie udało się przypisać lokalizacji: " + error.message); return; }
    setLocationForm({ location_id: "", location_role: "headquarters", note: "" });
    onMessage("Przypisano lokalizację do organizacji."); await loadDetails(selected.id);
  }

  async function unlinkLocation(link: OrgLocation) {
    if (!supabase || !selected || !window.confirm("Odłączyć lokalizację od organizacji? Sam punkt na mapie pozostanie bez zmian.")) return;
    const { error } = await supabase.from("organization_locations").update({ deleted_at: new Date().toISOString(), deleted_by: session.user.id, deletion_reason: "Odłączono z karty organizacji" }).eq("id", link.id);
    if (error) onMessage("Nie udało się odłączyć lokalizacji: " + error.message);
    else await loadDetails(selected.id);
  }

  const tabs = [
    ["overview", "DANE PODSTAWOWE"], ["structure", "STRUKTURA"], ["members", "CZŁONKOWIE"],
    ["locations", "LOKALIZACJE"], ["territories", "TERYTORIA"]
  ] as const;

  return <div className="organization-workspace">
    <aside className="organization-list-panel">
      <div className="panel-heading"><div><small>REJESTR STRUKTUR</small><h2>Organizacje</h2></div><button onClick={startNew} title="Dodaj organizację">＋</button></div>
      <input className="organization-search" placeholder="Szukaj organizacji…" value={query} onChange={e => setQuery(e.target.value)} />
      <select className="organization-filter" value={typeFilter} onChange={e => setTypeFilter(e.target.value)}><option value="">Wszystkie typy</option>{types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
      <div className="organization-list">
        {filtered.map(o => <button key={o.id} className={"organization-list-item" + (selectedId === o.id ? " selected" : "")} onClick={() => setSelectedId(o.id)}>
          <span className="organization-list-mark">◆</span><span className="organization-list-copy"><b>{o.name}</b><small>{o.organization_types?.name || "Bez kategorii"} · {statusLabel[o.status] || o.status}</small></span>
        </button>)}
        {!filtered.length && <div className="organization-empty-list"><span>◇</span><b>Brak wpisów</b><small>{organizations.length ? "Nie znaleziono organizacji spełniających filtr." : "Rejestr jest pusty. Dodaj pierwszą organizację, gdy będzie potrzebna."}</small></div>}
      </div>
      <div className="organization-list-footer">{organizations.length} {organizations.length === 1 ? "STRUKTURA" : "STRUKTUR"} W REJESTRZE</div>
    </aside>

    <section className="organization-card-panel">
      {!selected ? <div className="organization-welcome"><div className="organization-seal">W ’97</div><small>ARCHIWUM OPERACYJNE · WARSZAWA</small><h1>STRUKTURY I FRAKCJE</h1><p>Rejestr organizacji, grup wpływu i instytucji działających na terenie Warszawy.</p><button className="organization-primary" onClick={startNew}>＋ DODAJ ORGANIZACJĘ</button><span>Wpisy powstają w miarę rozwoju śledztwa i kampanii.</span></div> : <>
        <header className="organization-card-header">
          <div className="organization-emblem">{selected.emblem_path ? <img src={selected.emblem_path} alt="" /> : <span>◆</span>}</div>
          <div className="organization-title-block"><small>{selected.organization_types?.name || "ORGANIZACJA"} · {statusLabel[selected.status] || selected.status}</small><h1>{selected.name}</h1>{selected.full_name && <p>{selected.full_name}</p>}{selected.abbreviation && <b>{selected.abbreviation}</b>}</div>
          <div className="organization-card-actions"><button onClick={startEdit}>EDYTUJ KARTĘ</button><button onClick={() => void archiveOrganization()}>ARCHIWIZUJ</button></div>
        </header>
        <nav className="organization-card-tabs">{tabs.map(([key, label]) => <button key={key} className={tab === key ? "active" : ""} onClick={() => setTab(key)}>{label}</button>)}</nav>

        {tab === "overview" && <div className="organization-tab-content">
          <div className="organization-facts">
            <div><small>DATA POWSTANIA</small><b>{selected.founded_on || "Nieustalona"}</b></div>
            <div><small>OBSZAR DZIAŁANIA</small><b>{selected.operating_area || "Nieokreślony"}</b></div>
            <div><small>LICZBA CZŁONKÓW</small><b>{memberships.length}</b></div>
            <div><small>LOKALIZACJE</small><b>{orgLocations.length}</b></div>
          </div>
          <section className="organization-section"><small>CHARAKTERYSTYKA</small><p>{selected.description || "Brak opisu organizacji."}</p></section>
          <section className="organization-section"><small>OFICJALNE CELE</small><p>{selected.official_goals || "Nie ustalono."}</p></section>
          <section className="organization-section"><small>METODY DZIAŁANIA</small><p>{selected.methods || "Nie ustalono."}</p></section>
          <section className="organization-section"><small>HISTORIA</small><p>{selected.history || "Brak zapisów historycznych."}</p></section>
          {selected.gm_notes && <section className="organization-section organization-secret"><small>TAJNE / NOTATKI MG</small><p>{selected.gm_notes}</p></section>}
        </div>}

        {tab === "structure" && <div className="organization-tab-content">
          <section className="organization-section"><small>JEDNOSTKI PODLEGŁE</small>
            {relations.filter(r => r.parent_organization_id === selected.id).map(r => <div className="organization-relation-row" key={r.id}><b>{r.child?.name || "Nieznana organizacja"}</b><span>{r.relation_label || r.relation_type}</span></div>)}
            {!relations.some(r => r.parent_organization_id === selected.id) && <p>Nie zarejestrowano jednostek podrzędnych.</p>}
          </section>
          <section className="organization-section"><small>JEDNOSTKA NADRZĘDNA</small>
            {relations.filter(r => r.child_organization_id === selected.id).map(r => <div className="organization-relation-row" key={r.id}><b>{r.parent?.name || "Nieznana organizacja"}</b><span>{r.relation_label || r.relation_type}</span></div>)}
            {!relations.some(r => r.child_organization_id === selected.id) && <p>Organizacja nie ma przypisanej jednostki nadrzędnej.</p>}
          </section>
          <form className="organization-inline-form" onSubmit={addRelation}><h3>DODAJ JEDNOSTKĘ PODRZĘDNĄ</h3>
            <select required value={relationForm.child_organization_id} onChange={e => setRelationForm({ ...relationForm, child_organization_id: e.target.value })}><option value="">Wybierz organizację…</option>{organizations.filter(o => o.id !== selected.id && !relations.some(r => r.parent_organization_id === selected.id && r.child_organization_id === o.id)).map(o => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
            <input value={relationForm.relation_label} onChange={e => setRelationForm({ ...relationForm, relation_label: e.target.value })} placeholder="Opis relacji, np. komisariat podległy" />
            <textarea rows={2} value={relationForm.note} onChange={e => setRelationForm({ ...relationForm, note: e.target.value })} placeholder="Uwagi…" />
            <button disabled={busy || !relationForm.child_organization_id}>{busy ? "ZAPISYWANIE…" : "DODAJ RELACJĘ"}</button>
          </form>
        </div>}

        {tab === "members" && <div className="organization-tab-content">
          <section className="organization-section"><small>SKŁAD OSOBOWY · {memberships.length}</small>
            {memberships.map(m => <div className="organization-member-row" key={m.id}><div><b>{m.characters?.display_name || "Nieznana postać"}</b><span>{m.role_title || "Bez określonej funkcji"} · {m.membership_status === "active" ? "Aktywny" : m.membership_status}</span>{m.note && <small>{m.note}</small>}</div>{m.membership_status === "active" && <button onClick={() => void endMembership(m)}>ZAKOŃCZ</button>}</div>)}
            {!memberships.length && <p>Nie przypisano jeszcze żadnych postaci.</p>}
          </section>
          <form className="organization-inline-form" onSubmit={addMember}><h3>DODAJ POSTAĆ DO ORGANIZACJI</h3>
            <select required value={memberForm.character_id} onChange={e => setMemberForm({ ...memberForm, character_id: e.target.value })}><option value="">Wybierz postać…</option>{characters.filter(c => !memberships.some(m => m.character_id === c.id && m.membership_status === "active")).map(c => <option key={c.id} value={c.id}>{c.display_name}</option>)}</select>
            <input value={memberForm.role_title} onChange={e => setMemberForm({ ...memberForm, role_title: e.target.value })} placeholder="Funkcja / stanowisko" />
            <input type="date" value={memberForm.joined_on} onChange={e => setMemberForm({ ...memberForm, joined_on: e.target.value })} aria-label="Data dołączenia" />
            <textarea rows={2} value={memberForm.note} onChange={e => setMemberForm({ ...memberForm, note: e.target.value })} placeholder="Uwagi…" />
            <button disabled={busy || !memberForm.character_id}>{busy ? "ZAPISYWANIE…" : "DODAJ CZŁONKA"}</button>
          </form>
        </div>}

        {tab === "locations" && <div className="organization-tab-content">
          <section className="organization-section"><small>POWIĄZANE LOKALIZACJE · {orgLocations.length}</small>
            {orgLocations.map(link => <div className="organization-location-row" key={link.id}><div><b>{link.locations?.name || "Nieznana lokalizacja"}</b><span>{link.location_role === "headquarters" ? "Siedziba" : link.location_role === "branch" ? "Oddział" : link.location_role === "territory" ? "Obszar działalności" : "Inna lokalizacja"}{link.locations?.district ? " · " + link.locations.district : ""}</span>{link.note && <small>{link.note}</small>}</div><button onClick={() => void unlinkLocation(link)}>ODŁĄCZ</button></div>)}
            {!orgLocations.length && <p>Nie przypisano jeszcze lokalizacji.</p>}
          </section>
          <form className="organization-inline-form" onSubmit={addLocation}><h3>POWIĄŻ Z MAPĄ</h3>
            <select required value={locationForm.location_id} onChange={e => setLocationForm({ ...locationForm, location_id: e.target.value })}><option value="">Wybierz punkt na mapie…</option>{locations.filter(l => !orgLocations.some(x => x.location_id === l.id)).map(l => <option key={l.id} value={l.id}>{l.name}{l.district ? " · " + l.district : ""}</option>)}</select>
            <select value={locationForm.location_role} onChange={e => setLocationForm({ ...locationForm, location_role: e.target.value })}><option value="headquarters">Siedziba</option><option value="branch">Oddział</option><option value="territory">Obszar działalności (punkt)</option><option value="other">Inna lokalizacja</option></select>
            <input value={locationForm.note} onChange={e => setLocationForm({ ...locationForm, note: e.target.value })} placeholder="Uwagi…" />
            <button disabled={busy || !locationForm.location_id}>{busy ? "ZAPISYWANIE…" : "POWIĄŻ LOKALIZACJĘ"}</button>
          </form>
        </div>}

        {tab === "territories" && <div className="organization-tab-content">
          <section className="organization-section"><small>OBSZARY KONTROLI · {territories.length}</small>
            {territories.map(t => <div className="organization-territory-row" key={t.id}><i style={{ background: t.fill_color, borderColor: t.border_color }} /><div><b>{t.name}</b>{t.note && <small>{t.note}</small>}</div></div>)}
            {!territories.length && <p>Ta organizacja nie kontroluje jeszcze żadnego oznaczonego obszaru.</p>}
          </section>
          <div className="organization-territory-hint"><b>MAPA WPŁYWÓW</b><p>Obszary kontroli będą rysowane bezpośrednio na mapie Warszawy jako wielokąty. Można będzie przypisać organizacji wiele obszarów, nadać im kolor i zapisać historię zmian granic.</p><small>Model danych i zabezpieczenia terytoriów są już przygotowane. Narzędzie rysowania zostanie podłączone do mapy w następnym kroku.</small></div>
        </div>}
      </>}
    </section>

    {editor && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setEditor(false); }}><form className="organization-editor" onSubmit={saveOrganization}>
      <div className="editor-heading"><div><small>{form.id ? "AKTUALIZACJA REJESTRU" : "NOWY WPIS DO REJESTRU"}</small><h2>{form.id ? "Edytuj organizację" : "Nowa organizacja"}</h2></div><button type="button" onClick={() => setEditor(false)}>×</button></div>
      <div className="editor-grid">
        <label className="wide">NAZWA ORGANIZACJI<input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></label>
        <label className="wide">PEŁNA NAZWA<input value={form.full_name} onChange={e => setForm({ ...form, full_name: e.target.value })} /></label>
        <label>TYP ORGANIZACJI<select value={form.organization_type_id} onChange={e => setForm({ ...form, organization_type_id: e.target.value })}><option value="">Nieustalony</option>{types.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        <label>SKRÓT<input value={form.abbreviation} onChange={e => setForm({ ...form, abbreviation: e.target.value })} /></label>
        <label>STATUS<select value={form.status} onChange={e => setForm({ ...form, status: e.target.value })}><option value="active">Aktywna</option><option value="inactive">Nieaktywna</option><option value="archived">Archiwalna</option><option value="dissolved">Rozwiązana</option><option value="unknown">Nieustalona</option></select></label>
        <label>DATA POWSTANIA<input type="date" value={form.founded_on} onChange={e => setForm({ ...form, founded_on: e.target.value })} /></label>
        <label className="wide">OBSZAR DZIAŁANIA<input value={form.operating_area} onChange={e => setForm({ ...form, operating_area: e.target.value })} placeholder="np. Praga-Północ, cała Warszawa…" /></label>
        <label className="wide">ŚCIEŻKA DO GODŁA / EMBLEMATU<input value={form.emblem_path} onChange={e => setForm({ ...form, emblem_path: e.target.value })} placeholder="/images/organizations/…" /></label>
        <label className="wide">CHARAKTERYSTYKA<textarea rows={3} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} /></label>
        <label className="wide">OFICJALNE CELE<textarea rows={3} value={form.official_goals} onChange={e => setForm({ ...form, official_goals: e.target.value })} /></label>
        <label className="wide">METODY DZIAŁANIA<textarea rows={3} value={form.methods} onChange={e => setForm({ ...form, methods: e.target.value })} /></label>
        <label className="wide">HISTORIA<textarea rows={4} value={form.history} onChange={e => setForm({ ...form, history: e.target.value })} /></label>
        <label className="wide secret-field">TAJNE / NOTATKI MG<textarea rows={4} value={form.gm_notes} onChange={e => setForm({ ...form, gm_notes: e.target.value })} /></label>
        <label className="organization-checkbox wide"><input type="checkbox" checked={form.hierarchy_enabled} onChange={e => setForm({ ...form, hierarchy_enabled: e.target.checked })} /> ORGANIZACJA POSIADA ROZBUDOWANĄ STRUKTURĘ</label>
      </div>
      <div className="editor-footer"><button type="button" className="cancel" onClick={() => setEditor(false)}>ANULUJ</button><button className="save" disabled={saving}>{saving ? "ZAPISYWANIE…" : "ZAPISZ ORGANIZACJĘ"}</button></div>
    </form></div>}
  </div>;
}
