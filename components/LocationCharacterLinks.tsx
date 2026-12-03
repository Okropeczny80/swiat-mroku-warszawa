"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type CharacterOption = { id: string; display_name: string; occupation: string | null };
type DirectLink = { id: string; character_id: string; relation_label: string; note: string | null; characters?: { display_name: string; occupation: string | null } | null };
type MemberLink = { id: string; character_id: string; role_title: string | null; membership_status: string; organizations?: { name: string } | null; characters?: { display_name: string; occupation: string | null } | null };

export default function LocationCharacterLinks({ locationId, organizationIds, session, onMessage }: { locationId: string; organizationIds: string[]; session: any; onMessage: (message: string) => void }) {
  const [characters, setCharacters] = useState<CharacterOption[]>([]);
  const [direct, setDirect] = useState<DirectLink[]>([]);
  const [members, setMembers] = useState<MemberLink[]>([]);
  const [characterId, setCharacterId] = useState("");
  const [relation, setRelation] = useState("Bywa");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!supabase) return;
    const [characterRes, directRes, memberRes] = await Promise.all([
      supabase.from("characters").select("id,display_name,occupation").is("deleted_at", null).order("display_name"),
      supabase.from("location_character_links").select("id,character_id,relation_label,note,characters(display_name,occupation)").eq("location_id", locationId).is("deleted_at", null).order("created_at"),
      organizationIds.length ? supabase.from("organization_memberships").select("id,character_id,role_title,membership_status,organizations(name),characters(display_name,occupation)").in("organization_id", organizationIds).eq("membership_status", "active").is("deleted_at", null).order("created_at") : Promise.resolve({ data: [], error: null })
    ]);
    if (characterRes.error || directRes.error || memberRes.error) { onMessage("Nie udało się wczytać powiązań postaci: " + (characterRes.error || directRes.error || memberRes.error)?.message); return; }
    setCharacters(characterRes.data || []);
    setDirect((directRes.data || []) as unknown as DirectLink[]);
    setMembers((memberRes.data || []) as unknown as MemberLink[]);
  }, [locationId, organizationIds.join("|"), onMessage]);
  useEffect(() => { void load(); }, [load]);
  async function add(e: React.FormEvent) {
    e.preventDefault(); if (!supabase || !characterId) return;
    setBusy(true);
    const { error } = await supabase.from("location_character_links").insert({ location_id: locationId, character_id: characterId, relation_label: relation.trim() || "Powiązanie", note: note.trim() || null });
    setBusy(false);
    if (error) { onMessage("Nie udało się powiązać postaci z miejscem: " + error.message); return; }
    setCharacterId(""); setRelation("Bywa"); setNote(""); onMessage("Dodano powiązanie postaci z lokalizacją."); await load();
  }
  async function remove(link: DirectLink) {
    if (!supabase || !window.confirm("Usunąć bezpośrednie powiązanie tej postaci z miejscem?")) return;
    const { error } = await supabase.from("location_character_links").update({ deleted_at: new Date().toISOString(), deleted_by: session.user.id, deletion_reason: "Odłączono z karty lokalizacji" }).eq("id", link.id);
    if (error) onMessage("Nie udało się odłączyć postaci: " + error.message); else { onMessage("Odłączono postać od miejsca."); await load(); }
  }
  const memberRows = members.filter(m => m.characters && m.membership_status === "active");
  const memberKeys = new Set(memberRows.map(m => m.character_id));
  const directOnly = direct.filter(link => !memberKeys.has(link.character_id));
  return <section className="detail-section location-character-links">
    <small>POWIĄZANE POSTACIE · {new Set([...direct.map(x => x.character_id), ...memberRows.map(x => x.character_id)]).size}</small>
    {memberRows.length > 0 && <div className="location-character-group"><em>PERSONEL POWIĄZANYCH ORGANIZACJI</em>{memberRows.map(m => <div className="location-character-row" key={m.id}><b>{m.characters!.display_name}</b><span>{m.organizations?.name || "Organizacja"} · {m.role_title || "Członek"}</span></div>)}</div>}
    {directOnly.length > 0 && <div className="location-character-group"><em>POWIĄZANIA INDYWIDUALNE</em>{directOnly.map(link => <div className="location-character-row" key={link.id}><div><b>{link.characters?.display_name || "Nieznana postać"}</b><span>{link.relation_label}{link.note ? " · " + link.note : ""}</span></div><button type="button" onClick={() => void remove(link)}>ODŁĄCZ</button></div>)}</div>}
    {!memberRows.length && !directOnly.length && <p>Brak powiązanych postaci.</p>}
    <form className="location-character-form" onSubmit={add}>
      <select required value={characterId} onChange={e => setCharacterId(e.target.value)}><option value="">Wybierz postać do powiązania…</option>{characters.filter(c => !direct.some(x => x.character_id === c.id)).map(c => <option key={c.id} value={c.id}>{c.display_name}{c.occupation ? " · " + c.occupation : ""}</option>)}</select>
      <input value={relation} onChange={e => setRelation(e.target.value)} placeholder="Rodzaj relacji, np. Mieszka" />
      <input value={note} onChange={e => setNote(e.target.value)} placeholder="Notatka (opcjonalnie)" />
      <button type="submit" disabled={busy || !characterId}>{busy ? "ZAPISYWANIE…" : "＋ POWIĄŻ POSTAĆ"}</button>
    </form>
  </section>;
}
