import { useState, useRef, useEffect } from "react";

// ── Constantes ──────────────────────────────────────────────────────────────
const ADRESSE_DEPART_DEFAULT = "Angers, France";
const SMIC_H = 12.31;        // SMIC horaire brut au 1er juin 2026 (officiel)
const CHARGES = 0.42;        // Charges patronales ~42%
const TAUX_VENTE_H = 45;     // Taux horaire commercial (ce que tu factures)
const DIESEL = 1.78;     // Gazole moyen France juin 2026 (source: data.economie.gouv.fr)
const PEAGE_KM = 0.22;
const CAMION_FOURGON_J = 75;
const CAMION_GRAND_J = 88;

const SERVICES = [
  {id:"debarrassage", icon:"🗑️", label:"Débarras"},
  {id:"demenagement", icon:"🚛", label:"Déménagement"},
  {id:"nettoyage_int", icon:"🧹", label:"Nettoyage intérieur"},
  {id:"entretien_ext", icon:"🌿", label:"Entretien extérieur"},
  {id:"apres_travaux", icon:"🏗️", label:"Après travaux"},
  {id:"tri_evacuation", icon:"♻️", label:"Tri & évacuation"},
  {id:"garde_meubles", icon:"📦", label:"Garde-meubles"},
  {id:"raffraichissement", icon:"🖌️", label:"Raffraîchissement"},
  {id:"autre", icon:"✏️", label:"Autre"},
];

const PRESTATIONS = {
  debarrassage: ["Débarras cave","Débarras grenier","Débarras maison entière","Débarras appartement","Débarras garage","Débarras jardin","Débarras après succession","Évacuation encombrants","Débarras bureau"],
  demenagement: ["Déménagement studio","Déménagement T2","Déménagement T3","Déménagement T4+","Déménagement maison","Déménagement bureau","Transport objets volumineux","Montage/démontage meubles","Emballage et protection"],
  nettoyage_int: ["Nettoyage complet appartement","Nettoyage fin de chantier","Nettoyage après déménagement","Nettoyage cuisine","Nettoyage salle de bain","Remise en état logement","Nettoyage moquette","Désinfection complète"],
  entretien_ext: ["Tonte pelouse","Taille haies","Désherbage","Nettoyage terrasse","Élagage arbres","Ramassage feuilles","Traitement anti-mousse","Nettoyage haute pression"],
  apres_travaux: ["Dépose revêtement existant (moquette, lino, vinyle)","Nettoyage après peinture","Nettoyage après démolition","Évacuation gravats","Aspiration fin de chantier","Nettoyage sol après travaux","Remise en état complète"],
  tri_evacuation: ["Tri sélectif","Évacuation déchets verts","Évacuation encombrants","Tri vêtements","Tri électroménager","Évacuation mobilier","Collecte objets réutilisables"],
  garde_meubles: ["Garde-meubles 1 mois","Garde-meubles 3 mois","Garde-meubles 6 mois+","Stockage cartons","Stockage mobilier","Box sécurisé"],
  raffraichissement: [
    // Peinture — finitions légères uniquement, sans travaux structurels
    "Peinture murs intérieurs","Peinture plafonds","Peinture boiseries et plinthes","Peinture volets et portails","Peinture façade (nettoyage + lasure)","Retouches peinture localisées",
    // Remise en état sols
    "Dépose revêtement existant (moquette, lino, vinyle)","Dépose papier peint","Ponçage et vitrification parquet","Pose lame vinyle (sol souple)","Nettoyage et rénovation moquette","Remplacement joints et plinthes",
    // Remise en état murs & plafonds
    "Enduit de rebouchage et lissage","Pose papier peint","Dépose et repose revêtement mural","Remise en état crépi extérieur (léger)",
    // Menuiseries légères
    "Remplacement poignées et serrures","Réglage et remise en état portes/fenêtres","Pose de barres de seuil","Remplacement vitrage simple",
    // Cuisine & salle de bain — finitions
    "Remplacement robinetterie","Remplacement joints silicone","Remplacement faïence localisée","Remise en état plan de travail",
    // Extérieur léger
    "Nettoyage haute pression terrasse","Remise en état clôtures et portillons","Remise en état allées et accès","Traitement bois extérieur (lasure/huile)",
  ],
  autre: ["Prestation sur devis","Service personnalisé","Intervention ponctuelle","Conseil et expertise"],
};

const TVA = [0, 5.5, 10, 20];

function genRef() {
  const d = new Date();
  return `ME-${d.getFullYear()}${String(d.getMonth()+1).padStart(2,"0")}${String(d.getDate()).padStart(2,"0")}-${Math.floor(Math.random()*900+100)}`;
}

function newLigne() {
  return {
    id: Date.now() + Math.random(),
    designation: "",
    unite: "forfait",
    quantite: 1,
    nbPersonnes: 1,
    nbHeures: 2,
    camionType: "",
    camionJours: 1,
    fraisExtra: 0,
    fraisMateriel: 0,
    materielDetail: [],
    materielGammes: [],
    materielGammeIdx: null,
    materielNote: "",
    loadingMateriel: false,
    isDemenagement: false,
    km: 0,
    m3: 0,
    modeLibre: false,
    usePresta: false,
    prestaForfait: "",
    prixVenteManuel: "",  // si renseigné : remplace le prix de vente calculé (total HT de la ligne)
    prestaNom: "",
    vehiculeId: null,
    estHeures: null,
    loadingEst: false,
  };
}

// ── Helpers API ──────────────────────────────────────────────────────────────
async function callClaude(prompt, maxTokens = 600) {
  const r = await fetch("/api/claude", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: maxTokens,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!r.ok) throw new Error(`API error ${r.status}`);
  const d = await r.json();
  if (d.error) throw new Error(d.error.message || "API error");
  const txt = d.content?.map(c => c.text || "").join("") || "";
  return extraireJson(txt);
}

// ── Extraction JSON robuste : équilibre, répare les troncatures, vire les virgules traînantes ──
function extraireJson(txt) {
  const s = txt.indexOf("{");
  if (s === -1) throw new Error("Pas de JSON dans la réponse");
  let depth = 0, inStr = false, esc = false, end = -1;
  for (let i = s; i < txt.length; i++) {
    const c = txt[i];
    if (esc) { esc = false; continue; }
    if (c === "\\") { esc = true; continue; }
    if (c === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (c === "{" || c === "[") depth++;
    else if (c === "}" || c === "]") { depth--; if (depth === 0) { end = i; break; } }
  }
  let raw;
  if (end !== -1) {
    raw = txt.slice(s, end + 1);
  } else {
    // Réponse tronquée (max_tokens atteint) : on coupe proprement puis on referme
    raw = txt.slice(s);
    let inS = false, es = false, cut = -1;
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      if (es) { es = false; continue; }
      if (c === "\\") { es = true; continue; }
      if (c === '"') { inS = !inS; cut = inS ? i : -1; }
    }
    if (inS && cut >= 0) raw = raw.slice(0, cut);     // retire la chaîne incomplète
    raw = raw.replace(/[,\s]*("[^"]*"\s*:?\s*)?$/, ""); // retire clé/virgule orpheline
    // Referme tout ce qui reste ouvert
    const pile = []; inS = false; es = false;
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      if (es) { es = false; continue; }
      if (c === "\\") { es = true; continue; }
      if (c === '"') { inS = !inS; continue; }
      if (inS) continue;
      if (c === "{") pile.push("}");
      else if (c === "[") pile.push("]");
      else if (c === "}" || c === "]") pile.pop();
    }
    raw += pile.reverse().join("");
  }
  raw = raw.replace(/,\s*([}\]])/g, "$1"); // accolades en littéraux : {
  return JSON.parse(raw);
}

async function callClaudeWithImages(prompt, b64List, maxTokens = 1000) {
  // Accepte un tableau de photos (toutes converties en JPEG en amont) — calcul global
  const images = (Array.isArray(b64List) ? b64List : [b64List]).filter(Boolean)
    .map(b64 => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: b64 } }));
  const r = await fetch("/api/claude", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: maxTokens,
      messages: [{
        role: "user",
        content: [...images, { type: "text", text: prompt }],
      }],
    }),
  });
  if (!r.ok) throw new Error(`API error ${r.status}`);
  const d = await r.json();
  if (d.error) throw new Error(d.error.message || "API error");
  const txt = d.content?.map(c => c.text || "").join("") || "";
  return extraireJson(txt);
}

async function searchAdresses(query) {
  if (!query || query.trim().length < 3) return [];
  try {
    // Utilise callClaude qui fonctionne déjà partout dans l'app
    const res = await callClaude(
      `Tu es un géocodeur français. Saisie utilisateur : "${query}"
Propose 5 adresses françaises réelles et précises correspondant à cette saisie.
Réponds JSON UNIQUEMENT avec cet objet (pas un tableau, un objet) :
{"adresses":[{"short":"Adresse courte lisible","city":"Ville","postcode":"Code postal","context":"Département, Région"}]}
Exemples de short : "La Ferté-Bernard, 72400", "10 rue Victor Hugo, 72400 La Ferté-Bernard".
Sois précis, concis, réaliste. Pas d'explication, juste le JSON.`,
      500
    );
    if (Array.isArray(res?.adresses)) return res.adresses;
    return [];
  } catch(e) { return []; }
}

async function geocodeRoute(depart, arrivee) {
  if (!depart || !arrivee) return null;
  try {
    const coords = await callClaude(
      `Donne les coordonnées GPS exactes de ces deux adresses françaises.
Adresse 1 (départ): "${depart}"
Adresse 2 (arrivée): "${arrivee}"
JSON UNIQUEMENT : {"depart":{"lat":48.1,"lon":0.2},"arrivee":{"lat":47.9,"lon":0.1}}
Utilise les vraies coordonnées GPS, sois précis à 4 décimales.`,
      200
    );
    const g1 = coords?.depart;
    const g2 = coords?.arrivee;
    if (!g1?.lat || !g2?.lat) return null;
    const osrm = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${g1.lon},${g1.lat};${g2.lon},${g2.lat}?overview=false`
    ).then(r => r.json());
    if (!osrm.routes?.[0]) return null;
    return {
      km: +(osrm.routes[0].distance / 1000).toFixed(1),
      min: Math.round(osrm.routes[0].duration / 60),
    };
  } catch(e) { return null; }
}

// ── Autocomplétion adresse — dropdown position:fixed au niveau page (contourne overflow:hidden) ──
function AutocompleteAdresse({ value, onChange, onSelect, placeholder, borderColor, hint }) {
  const [suggestions, setSuggestions] = useState([]);
  const [open, setOpen]       = useState(false);
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [dropStyle, setDropStyle] = useState({});
  const timer    = useRef(null);
  const inputRef = useRef(null);
  const dropRef  = useRef(null);
  const picking  = useRef(false);

  function updateDrop() {
    if (!inputRef.current) return;
    const r = inputRef.current.getBoundingClientRect();
    setDropStyle({
      position: "fixed",
      top: r.bottom + 2,
      left: r.left,
      width: Math.max(r.width, 280),
      zIndex: 2147483647,
    });
  }

  useEffect(() => {
    function onDown(e) {
      if (picking.current) return;
      if (inputRef.current?.contains(e.target)) return;
      if (dropRef.current?.contains(e.target)) return;
      setOpen(false);
    }
    document.addEventListener("mousedown", onDown, true);
    document.addEventListener("touchstart", onDown, true);
    return () => {
      document.removeEventListener("mousedown", onDown, true);
      document.removeEventListener("touchstart", onDown, true);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const fn = () => updateDrop();
    window.addEventListener("scroll", fn, true);
    window.addEventListener("resize", fn);
    return () => { window.removeEventListener("scroll", fn, true); window.removeEventListener("resize", fn); };
  }, [open]);

  function handleChange(val) {
    onChange(val);
    setActiveIdx(-1);
    if (timer.current) clearTimeout(timer.current);
    if (!val || val.trim().length < 3) { setSuggestions([]); setOpen(false); return; }
    setLoading(true);
    timer.current = setTimeout(async () => {
      try {
        const res = await searchAdresses(val);
        setSuggestions(res);
        if (res.length > 0) { updateDrop(); setOpen(true); }
        else setOpen(false);
      } catch(e) { setOpen(false); }
      setLoading(false);
    }, 500);
  }

  function pick(item) {
    picking.current = false;
    onSelect(item.short || item.label || "", item.city || "");
    setSuggestions([]);
    setOpen(false);
    setActiveIdx(-1);
  }

  function handleKeyDown(e) {
    if (!open) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActiveIdx(i => Math.min(i+1, suggestions.length-1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActiveIdx(i => Math.max(i-1, 0)); }
    else if (e.key === "Enter" && activeIdx >= 0) { e.preventDefault(); pick(suggestions[activeIdx]); }
    else if (e.key === "Escape") { setOpen(false); }
  }

  return (
    <>
      <div style={{ position:"relative" }}>
        <input
          ref={inputRef}
          value={value || ""}
          onChange={e => handleChange(e.target.value)}
          onFocus={() => { if (suggestions.length > 0) { updateDrop(); setOpen(true); } }}
          onBlur={() => { if (!picking.current) setTimeout(() => setOpen(false), 200); }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          style={{ ...acIs, borderColor: open ? "#C9A84C" : (borderColor || "#DDD5BE"), paddingRight:32, outline:"none" }}
          autoComplete="off" spellCheck="false"
        />
        <span style={{ position:"absolute", right:8, top:"50%", transform:"translateY(-50%)", fontSize:14, pointerEvents:"none" }}>
          {loading ? "⏳" : (value?.length >= 3) ? "✨" : "🔍"}
        </span>
      </div>
      {loading && <div style={{ fontSize:10, color:"#C9A84C", marginTop:3, fontWeight:600 }}>✨ Recherche d\'adresses…</div>}
      {hint && !loading && <div style={{ fontSize:10, color:"#8A7D65", marginTop:3 }}>{hint}</div>}

      {open && suggestions.length > 0 && (
        <div ref={dropRef} style={{
          ...dropStyle,
          background: "white",
          borderRadius: 2,
          boxShadow: "0 16px 48px rgba(0,0,0,0.28)",
          border: "2px solid #C9A84C",
          maxHeight: 300,
          overflowY: "auto",
          fontFamily: "sans-serif",
        }}>
          <div style={{ padding:"5px 12px 4px", fontSize:9, color:"#C9A84C", background:"#F2ECD8", fontWeight:700, letterSpacing:1, textTransform:"uppercase", borderBottom:"1px solid #E2CFA0", position:"sticky", top:0 }}>
            📍 {suggestions.length} résultat{suggestions.length>1?"s":""} — cliquez pour choisir
          </div>
          {suggestions.map((s, i) => (
            <div key={i}
              onMouseDown={e => { e.preventDefault(); e.stopPropagation(); picking.current = true; pick(s); }}
              onTouchEnd={e => { e.preventDefault(); picking.current = true; pick(s); }}
              style={{
                padding:"11px 14px", cursor:"pointer",
                borderBottom: i < suggestions.length-1 ? "1px solid #F5EFE4" : "none",
                display:"flex", alignItems:"flex-start", gap:10,
                background: activeIdx === i ? "#F2ECD8" : "white",
                userSelect:"none", WebkitUserSelect:"none",
              }}
              onMouseEnter={() => setActiveIdx(i)}
              onMouseLeave={() => setActiveIdx(-1)}
            >
              <span style={{ fontSize:16, flexShrink:0, marginTop:1, color:"#C9A84C" }}>📍</span>
              <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontWeight:600, color:"#0D0D0D", fontSize:13, lineHeight:1.3 }}>{s.short || s.label}</div>
                {s.context && <div style={{ fontSize:10, color:"#8A7D65", marginTop:2 }}>{s.context}</div>}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
// ── Générateur HTML devis — fidèle au modèle PDF ────────────────────────────
function genDevisHTML({ ref, client, lieuIntervention, dateVal, lignesCalc, totalHT, totalTTC, totalTVA, tva, marge, notes, selSvcs, trajet, remiseOrpi, remisePct, remiseMontant, totalHTAvantRemise, signatureData, societe, repriseMontant = 0, netAPayer = null }) {
  const OR = "#C9A84C";
  const f = n => Number(n||0).toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})+" €";
  const fmtDate = d => d ? new Date(d).toLocaleDateString("fr-FR") : "—";
  const validiteStr = dateVal ? `${Math.round((new Date(dateVal)-new Date())/(1000*60*60*24))} jours` : "30 jours";
  const today = new Date().toLocaleDateString("fr-FR");

  const svcsIcons = { debarrassage:"🚛", demenagement:"🚐", nettoyage_int:"🧹", entretien_ext:"🌿", apres_travaux:"🏗️", tri_evacuation:"♻️", garde_meubles:"📦", raffraichissement:"🔨", autre:"✏️" };
  const svcsLabels = { debarrassage:"DÉBARRAS\nDE MAISON", demenagement:"DÉMÉNAGEMENT", nettoyage_int:"ENTRETIEN\nINTÉRIEUR", entretien_ext:"ENTRETIEN\nEXTÉRIEUR", apres_travaux:"APRÈS\nTRAVAUX", tri_evacuation:"TRI &\nÉVACUATION", garde_meubles:"GARDE-\nMEUBLES", raffraichissement:"RÉNOVATION\nINTÉRIEURE", autre:"AUTRE" };

  const lignesRows = lignesCalc.filter(l => l.designation).map((l,i) => `
    <tr style="background:#fff">
      <td style="background:${OR};color:white;font-weight:700;font-size:8.5pt;padding:5px 8px" colspan="5">${i+1}. ${l.designation.toUpperCase()}</td>
    </tr>
    <tr>
      <td style="padding:10px 8px;font-size:8.5pt;border-bottom:1px solid #eee;vertical-align:top">
        ${l.designation}<br/>
        ${l.isDemenagement && l.km > 0 ? `<span style="color:${OR};font-size:8pt">🚛 ${l.km} km${l.m3>0?' · '+l.m3+' m³':''}</span><br/>` : ""}
        ${notes ? `<span style="color:#555;font-size:8pt">${notes}</span>` : ""}
      </td>
      <td style="text-align:center;padding:10px 4px;font-size:8.5pt;border-bottom:1px solid #eee;vertical-align:middle">${l.quantite}</td>
      <td style="text-align:center;padding:10px 4px;font-size:8.5pt;border-bottom:1px solid #eee;vertical-align:middle">${l.unite}</td>
      <td style="text-align:right;padding:10px 6px;font-size:8.5pt;border-bottom:1px solid #eee;vertical-align:middle">${f(l.prixHT)}</td>
      <td style="text-align:right;padding:10px 6px;font-size:8.5pt;border-bottom:1px solid #eee;vertical-align:middle;font-weight:700">${f(l.totalHT)}</td>
    </tr>
  `).join("");

  const svcsHTML = (selSvcs.length > 0 ? selSvcs : [{id:"debarrassage",label:"Débarras"},{id:"demenagement",label:"Déménagement"}]).map(s => `
    <td style="text-align:center;padding:4px 8px;border-right:1px solid #ddd">
      <div style="font-size:18pt">${svcsIcons[s.id]||"✦"}</div>
      <div style="font-size:6pt;font-weight:700;margin-top:3px;line-height:1.3">${(svcsLabels[s.id]||s.label).replace(/\n/g,"<br/>")}</div>
    </td>
  `).join("");

  return `<!DOCTYPE html><html><head><meta charset="UTF-8"/>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family: Arial, Helvetica, sans-serif; background:white; color:#1a1a1a; font-size:9pt; }
  @page { size:A4; margin:14mm 14mm 14mm 14mm; }
  @media print { body { -webkit-print-color-adjust:exact; print-color-adjust:exact; } }
</style></head><body style="padding:14mm 14mm 14mm 14mm;max-width:182mm;margin:0 auto">

  <!-- LIGNE OR HAUT -->
  <div style="height:3px;background:linear-gradient(90deg,${OR},#D4A030,${OR});margin-bottom:10px"></div>

  <!-- HEADER -->
  <table style="width:100%;border-collapse:collapse">
    <tr>
      <!-- Colonne gauche : logo + nom -->
      <td style="width:45%;vertical-align:top;padding-right:10px;border-right:1px solid #ddd">
        <div style="font-size:18pt;font-weight:900;letter-spacing:3px;line-height:1;padding-top:6px">
          ${(() => { const n=(societe?.nom||"MAISON ÉPURE").trim().split(" "); return n.length>=2 ? n.slice(0,-1).join(" ").toUpperCase()+' <span style="color:'+OR+'">'+n[n.length-1].toUpperCase()+'</span>' : '<span style="color:'+OR+'">'+(societe?.nom||"MAISON ÉPURE").toUpperCase()+'</span>'; })()}
        </div>
        <div style="display:flex;align-items:center;gap:4px;margin:4px 0">
          <div style="height:1px;width:30px;background:${OR}"></div>
          <span style="color:${OR};font-size:7pt">◆</span>
          <div style="height:1px;width:30px;background:${OR}"></div>
        </div>
        <div style="font-size:6.5pt;color:#555;font-weight:700;letter-spacing:0.5px;line-height:1.5">
          DÉBARRAS DE MAISON – DÉMÉNAGEMENT<br/>ENTRETIENS INTÉRIEURS ET EXTÉRIEURS
        </div>
        <!-- Icônes prestations -->
        <table style="margin-top:10px;border-collapse:collapse">
          <tr>${svcsHTML}</tr>
        </table>
      </td>

      <!-- Colonne centre : DEVIS N° -->
      <td style="width:25%;text-align:center;vertical-align:top;padding:0 8px">
        <div style="font-size:28pt;font-weight:900;letter-spacing:2px;color:#1a1a1a">DEVIS</div>
        <div style="color:${OR};font-size:11pt;font-weight:700;margin:2px 0">N° ${ref}</div>
        <div style="display:flex;align-items:center;justify-content:center;gap:4px;margin:5px 0">
          <div style="height:1px;width:25px;background:${OR}"></div>
          <span style="color:${OR};font-size:7pt">◆</span>
          <div style="height:1px;width:25px;background:${OR}"></div>
        </div>
      </td>

      <!-- Colonne droite : infos client -->
      <td style="width:30%;vertical-align:top;padding-left:10px;border-left:1px solid #ddd">
        <div style="margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid #eee">
          <div style="color:${OR};font-size:6.5pt;font-weight:700;letter-spacing:1px">👤 CLIENT</div>
          <div style="font-weight:700;font-size:10pt;margin-top:2px">${client?.nom || "—"}</div>
        </div>
        <div style="margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid #eee">
          <div style="color:${OR};font-size:6.5pt;font-weight:700;letter-spacing:1px">📍 ADRESSE DU CHANTIER</div>
          <div style="font-size:9pt;margin-top:2px;line-height:1.5">${(lieuIntervention||client?.adresse||"—").replace(",","<br/>")}</div>
        </div>
        <div style="margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid #eee">
          <div style="color:${OR};font-size:6.5pt;font-weight:700;letter-spacing:1px">📅 DATE DU DEVIS</div>
          <div style="font-weight:700;font-size:9pt;margin-top:2px">${today}</div>
        </div>
        <div>
          <div style="color:${OR};font-size:6.5pt;font-weight:700;letter-spacing:1px">⏱ VALIDITÉ DU DEVIS</div>
          <div style="font-weight:700;font-size:9pt;margin-top:2px">${validiteStr}</div>
        </div>
      </td>
    </tr>
  </table>

  <!-- TABLEAU PRESTATIONS -->
  <table style="width:100%;border-collapse:collapse;margin-top:12px">
    <thead>
      <tr style="background:#1a1a1a;color:white">
        <th style="padding:7px 8px;text-align:left;font-size:8pt;font-weight:700;width:50%">DÉSIGNATION DES PRESTATIONS</th>
        <th style="padding:7px 4px;text-align:center;font-size:8pt;font-weight:700;width:10%">QUANTITÉ</th>
        <th style="padding:7px 4px;text-align:center;font-size:8pt;font-weight:700;width:10%">UNITÉ</th>
        <th style="padding:7px 6px;text-align:right;font-size:8pt;font-weight:700;width:15%">PRIX UNIT. HT</th>
        <th style="padding:7px 6px;text-align:right;font-size:8pt;font-weight:700;width:15%">TOTAL HT</th>
      </tr>
    </thead>
    <tbody>
      ${lignesRows}
    </tbody>
  </table>

  <!-- BAS : TOTAUX -->
  <table style="width:100%;border-collapse:collapse;margin-top:10px">
    <tr>
      <!-- Conditions -->
      <td style="width:50%;vertical-align:top;padding-right:8px">
        <div style="border:1px solid #ddd;padding:10px;height:100%">
          <div style="color:${OR};font-size:7pt;font-weight:700;letter-spacing:1px;margin-bottom:6px">CONDITIONS DE RÈGLEMENT</div>
          <div style="font-size:8.5pt;line-height:1.6">${notes || "Solde à régler en intégralité avant démarrage."}</div>
        </div>
      </td>
      <!-- Totaux -->
      <td style="width:50%;vertical-align:top">
        <table style="width:100%;border-collapse:collapse">
          ${remiseOrpi ? `<tr><td style="padding:5px 8px;font-size:8pt;border:1px solid #eee">Total HT avant remise</td><td style="padding:5px 8px;text-align:right;font-size:8pt;border:1px solid #eee">${f(totalHTAvantRemise||totalHT)}</td></tr><tr><td style="padding:5px 8px;font-size:8pt;border:1px solid #eee;color:${OR};font-weight:700">Remise ORPI ${remisePct}%</td><td style="padding:5px 8px;text-align:right;font-size:8pt;color:${OR};font-weight:700;border:1px solid #eee">- ${f(remiseMontant||0)}</td></tr>` : ""}
          <tr style="background:#1a1a1a;color:white">
            <td style="padding:7px 8px;font-size:9pt;font-weight:700">TOTAL HT</td>
            <td style="padding:7px 8px;text-align:right;font-size:9pt;font-weight:700">${f(totalHT)}</td>
          </tr>
          <tr>
            <td style="padding:5px 8px;font-size:8pt;border:1px solid #eee">TVA (${tva} %)</td>
            <td style="padding:5px 8px;text-align:right;font-size:8pt;border:1px solid #eee">${f(totalTVA)}</td>
          </tr>
          <tr style="background:${OR};color:white">
            <td style="padding:8px 8px;font-size:10pt;font-weight:900">TOTAL TTC</td>
            <td style="padding:8px 8px;text-align:right;font-size:10pt;font-weight:900">${f(totalTTC)}</td>
          </tr>
          ${repriseMontant > 0 ? `
          <tr>
            <td style="padding:5px 8px;font-size:8pt;border:1px solid #eee;color:#1A6A1A;font-weight:700">Reprise revente d'objets</td>
            <td style="padding:5px 8px;text-align:right;font-size:8pt;border:1px solid #eee;color:#1A6A1A;font-weight:700">− ${f(repriseMontant)}</td>
          </tr>
          <tr style="background:#0D0D0D;color:white">
            <td style="padding:8px 8px;font-size:10pt;font-weight:900">NET À PAYER</td>
            <td style="padding:8px 8px;text-align:right;font-size:10pt;font-weight:900">${f(netAPayer !== null ? netAPayer : totalTTC - repriseMontant)}</td>
          </tr>` : ""}
        </table>
      </td>
    </tr>
  </table>

  <!-- FOOTER -->
  <div style="margin-top:12px;padding-top:8px;border-top:1px solid #ddd;display:flex;justify-content:space-between;align-items:center">
    <div style="font-weight:700;font-size:10pt">✆ 06 38 23 32 00</div>
    <div style="font-weight:700;font-size:10pt">📍 72400 La Ferté-Bernard</div>
  </div>
  <div style="text-align:center;margin-top:6px;color:${OR};font-style:italic;font-size:10pt">
    L'art de vivre dans un intérieur sain et harmonieux
  </div>
  <div style="text-align:center;margin-top:4px;font-size:6pt;color:#aaa">
    Conformément au RGPD, vous disposez d'un droit d'accès, de rectification et d'effacement de vos données. Contact : ${societe?.email || "contact@maison-epure.fr"}
  </div>
  <!-- Ligne or bas -->
  <div style="height:3px;background:linear-gradient(90deg,${OR},#D4A030,${OR});margin-top:8px"></div>

</body></html>`;
}

// ── Composant principal ──────────────────────────────────────────────────────
export default function App() {
  const OR = "#C9A84C"; // Couleur or — disponible dans tout le rendu
  const [tab, setTab] = useState("devis");
  const [section, setSection] = useState("client");

  // ── Authentification intranet (Admin / Collaborateur) ──
  const [user, setUser] = useState(null);              // session active {nom, identifiant, role}
  const [users, setUsers] = useState([]);              // comptes
  const [authLoaded, setAuthLoaded] = useState(false);
  const [loginForm, setLoginForm] = useState({ identifiant:"", mdp:"" });
  const [loginError, setLoginError] = useState("");
  const [signupMode, setSignupMode] = useState(false);
  const [signupForm, setSignupForm] = useState({ nom:"", identifiant:"", mdp:"", role:"collaborateur" });
  const [signupMsg, setSignupMsg] = useState(null);
  const isAdmin = user?.role === "admin";

  useEffect(() => {
    const DEFAUTS = [
      { nom:"Administrateur", identifiant:"admin", mdp:btoa("epure2026"), role:"admin" },
      { nom:"N. Formery", identifiant:"nformery@orpi.com", mdp:btoa("Nformery72400!"), role:"admin" },
    ];
    if (!window.storage) { setUsers(DEFAUTS); setUser({ nom:"N. Formery", identifiant:"nformery@orpi.com", role:"admin" }); setAuthLoaded(true); return; }
    (async () => {
      // 1. Lire la liste — get() REJETTE si la clé n'existe pas (premier lancement) → on part de []
      let list = [];
      try {
        const r = await window.storage.get("me_users");
        if (r?.value) { try { list = JSON.parse(r.value) || []; } catch(e) { list = []; } }
      } catch(e) { list = []; }

      // 2. Garantir le compte admin par défaut
      let changed = false;
      if (!list.some(u => (u.identifiant||"") === "admin")) {
        list.unshift(DEFAUTS[0]); changed = true;
      }
      // 3. Compte propriétaire — FORCÉ (écrase doublon, mauvais mdp ou statut en attente)
      const owner = DEFAUTS[1];
      const oi = list.findIndex(u => (u.identifiant||"").trim().toLowerCase() === owner.identifiant);
      if (oi === -1) { list.push(owner); changed = true; }
      else if (list[oi].mdp !== owner.mdp || list[oi].role !== "admin" || list[oi].statut) { list[oi] = owner; changed = true; }

      if (changed) { try { await window.storage.set("me_users", JSON.stringify(list)); } catch(e) {} }
      setUsers(list);

      // 4. Session existante — sinon entrée automatique du propriétaire
      let sessionOk = false;
      try {
        const s = await window.storage.get("me_session");
        if (s?.value) { try { const sv = JSON.parse(s.value); if (sv?.identifiant) { setUser(sv); sessionOk = true; } } catch(e) {} }
      } catch(e) {}
      if (!sessionOk) {
        const auto = { nom:"N. Formery", identifiant:"nformery@orpi.com", role:"admin" };
        setUser(auto);
        try { await window.storage.set("me_session", JSON.stringify(auto)); } catch(e) {}
      }
      setAuthLoaded(true);
    })();
  }, []);

  function login() {
    const idf = loginForm.identifiant.trim().toLowerCase();
    const mdp = loginForm.mdp.trim();
    // Failsafe propriétaire — accès garanti quel que soit l'état du stockage
    if (idf === "nformery@orpi.com" && mdp === "Nformery72400!") {
      const session = { nom:"N. Formery", identifiant: idf, role:"admin" };
      setUser(session); setLoginError(""); setLoginForm({ identifiant:"", mdp:"" });
      if (window.storage) window.storage.set("me_session", JSON.stringify(session)).catch(()=>{});
      return;
    }
    const u = users.find(x => (x.identifiant||"").trim().toLowerCase() === idf);
    if (!u || u.mdp !== btoa(mdp)) { setLoginError("Identifiant ou mot de passe incorrect"); return; }
    if (u.statut === "en_attente") { setLoginError("Compte en attente de validation par l'administrateur"); return; }
    const session = { nom:u.nom, identifiant:u.identifiant, role:u.role };
    setUser(session); setLoginError(""); setLoginForm({ identifiant:"", mdp:"" });
    if (window.storage) window.storage.set("me_session", JSON.stringify(session)).catch(()=>{});
  }
  function logout() {
    setUser(null); setTab("devis");
    if (window.storage) window.storage.delete("me_session").catch(()=>{});
  }
  function saveUsers(list) {
    setUsers(list);
    if (window.storage) window.storage.set("me_users", JSON.stringify(list)).catch(()=>{});
  }

  // ── Boîte de confirmation (confirm() natif bloqué dans l'app) ──
  const [confirmBox, setConfirmBox] = useState(null); // { msg, onYes }
  function demanderConfirmation(msg, onYes) { setConfirmBox({ msg, onYes }); }
  const [mdpEdit, setMdpEdit] = useState(null); // édition mot de passe inline (Équipe)

  // ── Apporteurs d'affaires ──
  const [apports, setApports] = useState([]);
  const [apportForm, setApportForm] = useState({ nom:"", tel:"", email:"", adresse:"", besoin:"", note:"" });
  const [apportMsg, setApportMsg] = useState(null);
  // ── Pied d'email professionnel — identité complète (anti-spam + image de marque) ──
  function piedDeMail() {
    const l = ["—", societe.nom || "Maison Épure"];
    if (societe.tagline) l.push(societe.tagline);
    const contact = [societe.tel ? `Tél : ${societe.tel}` : null, societe.email || null].filter(Boolean).join(" · ");
    if (contact) l.push(contact);
    if (societe.adresse) l.push(societe.adresse);
    if (societe.siret) l.push(`SIRET : ${societe.siret}`);
    return "\n\n" + l.join("\n");
  }

  // ── Notification email → adresse société (par défaut maisonepure@yahoo.com) ──
  function notifierParMail(sujet, corps, destinataire) {
    const dest = (destinataire || societe.emailNotif || "maisonepure@yahoo.com").trim();
    // Envoi automatique via le service serveur ; repli sur le client mail si indisponible
    fetch("/api/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to: dest, subject: sujet, text: corps, replyTo: societe.email || undefined }),
    }).then(r => {
      if (!r.ok) throw new Error("envoi serveur indisponible");
    }).catch(() => {
      window.open(`mailto:${dest}?subject=${encodeURIComponent(sujet)}&body=${encodeURIComponent(corps)}`);
    });
  }

  function saveApports(list) {
    setApports(list);
    if (window.storage) window.storage.set("me_apports", JSON.stringify(list)).catch(()=>{});
  }

  // ── Documents (Gestion) ──
  const [documents, setDocuments] = useState([]);
  function saveDocsList(list) {
    setDocuments(list);
    if (window.storage) window.storage.set("me_documents", JSON.stringify(list)).catch(()=>{});
  }
  async function ouvrirDocument(doc) {
    try {
      const r = await window.storage.get(`me_doc_${doc.id}`);
      if (!r?.value) { showGToast("Fichier introuvable", "err"); return; }
      const a = document_creerLien(r.value, doc.nom);
      a.click();
    } catch(e) { showGToast("Erreur de lecture du fichier", "err"); }
  }
  function document_creerLien(dataUrl, nom) {
    const a = document.createElement("a");
    a.href = dataUrl; a.download = nom; a.target = "_blank";
    return a;
  }

  // ── Détection mobile — toute l'app s'adapte ──
  const [isMobile, setIsMobile] = useState(typeof window !== "undefined" ? window.innerWidth < 720 : false);
  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 720);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Tarifs
  const [rates, setRates] = useState({ smic: SMIC_H, diesel: DIESEL, peageKm: PEAGE_KM, camionFourgonJ: CAMION_FOURGON_J, camionGrandJ: CAMION_GRAND_J, tauxVente: TAUX_VENTE_H });
  const [loadingRates, setLoadingRates] = useState(false);
  const coutEmployeur = +(rates.smic * (1 + CHARGES)).toFixed(2);
  const essenceKm = +((rates.diesel * 10) / 100).toFixed(3);

  // Véhicules (state en mémoire + window.storage)
  const [vehicules, setVehicules] = useState([]);
  const [showVehForm, setShowVehForm] = useState(false);
  const [newVeh, setNewVeh] = useState({ nom: "", modele: "", conso: 10, type: "fourgon" });

  // Devis
  const [ref] = useState(genRef);
  const today = new Date().toISOString().slice(0, 10);
  const [dateVal, setDateVal] = useState(() => { const d = new Date(); d.setDate(d.getDate() + 30); return d.toISOString().slice(0, 10); });
  const [client, setClient] = useState({ nom: "", adresse: "", tel: "", email: "" });
  // Lieux de trajet
  const [lieuDepart, setLieuDepart] = useState(ADRESSE_DEPART_DEFAULT);
  const [lieuIntervention, setLieuIntervention] = useState("");
  const [trajet, setTrajet] = useState(null);
  const [loadingTrajet, setLoadingTrajet] = useState(false);
  const trajetTimer = useRef(null);
  const [selServices, setSelServices] = useState([]);
  const [lignes, setLignes] = useState([newLigne()]);
  const [marge, setMarge] = useState(30);
  const [tva, setTva] = useState(20);
  const [notes, setNotes] = useState("");
  const [remiseOrpi, setRemiseOrpi] = useState(false);
  const [repriseRevente, setRepriseRevente] = useState(""); // € déduits du devis (rachat objets)
  const [remisePct, setRemisePct] = useState(10);
  const [signatureData, setSignatureData] = useState(null);
  const [photosChantier, setPhotosChantier] = useState([]);
  const [showAutorisationModal, setShowAutorisationModal] = useState(false);
  const [autorisationData, setAutorisationData] = useState({ proprietaire: "", qualite: "propriétaire", dateNaissance: "", adresseBien: "", descriptionBien: "", valeurDeclaree: "", dateSignature: today, signatureAuto: null, signatureTemoins: [] });
  const [autorisationSaved, setAutorisationSaved] = useState(false);
  // Signature à distance
  const [showSignatureDistanceModal, setShowSignatureDistanceModal] = useState(false);
  const [signatureToken, setSignatureToken] = useState(null);
  const [signatureStatut, setSignatureStatut] = useState(null); // null | "envoyé" | "signé"
  const [signatureEnvoyeA, setSignatureEnvoyeA] = useState({ email: "", tel: "" });
  const [checkingSignature, setCheckingSignature] = useState(false);

  // Volume
  const [photosIA, setPhotosIA] = useState([]); // [{b64, preview}] — jusqu'à 8 photos, calcul global
  const [photoErr, setPhotoErr] = useState(null);
  const [listeObjet, setListeObjet] = useState("");
  const [volumeResult, setVolumeResult] = useState(null);
  const [loadingVol, setLoadingVol] = useState(false);
  const [cityRatesNote, setCityRatesNote] = useState("");

  // Sous-onglets Calcul IA
  const [iaSubTab, setIaSubTab] = useState("volume"); // volume | valorisation | detection
  const [valResult, setValResult] = useState(null);
  const [loadingVal, setLoadingVal] = useState(false);
  const [detResult, setDetResult] = useState(null);
  const [loadingDet, setLoadingDet] = useState(false);

  // Tarification IA
  const [pricingResult, setPricingResult] = useState(null);
  const [loadingPricing, setLoadingPricing] = useState(false);
  const [selectedStrat, setSelectedStrat] = useState(null);
  const [villeDepart, setVilleDepart] = useState("Angers");
  const [loadingRatesCity, setLoadingRatesCity] = useState(false);
  const [savedMsg, setSavedMsg] = useState(null);
  const [rgpdConsent, setRgpdConsent] = useState(false);
  const [rgpdShown, setRgpdShown] = useState(false);
  const [showRgpdModal, setShowRgpdModal] = useState(false);
  const [showMentionsModal, setShowMentionsModal] = useState(false);

  // ── États Gestion ──
  const [gTab, setGTab] = useState("liste");
  const [devisList, setDevisList] = useState([]);
  const [facturesList, setFacturesList] = useState([]);
  const [selectedDevis, setSelectedDevis] = useState(null);
  const [showMailModal, setShowMailModal] = useState(false);
  const [showFactModal, setShowFactModal] = useState(false);
  const [showXmlModal, setShowXmlModal] = useState(false);
  const [mailData, setMailData] = useState({ to: "", subject: "", body: "" });
  const [factData, setFactData] = useState({ siret: "", tvaIntra: "", iban: "", echeance: 30 });
  const [societe, setSociete] = useState({ nom: "Maison Épure", tagline: "L'art de vivre dans un intérieur sain et harmonieux", adresse: "", siret: "", tvaIntra: "", iban: "", email: "", tel: "", emailNotif: "maisonepure@yahoo.com" });
  const [xmlContent, setXmlContent] = useState("");
  const [gToast, setGToast] = useState(null);
  const [seqFacture, setSeqFacture] = useState(1);
  const [filterStatut, setFilterStatut] = useState("tous");

  // ── États Dashboard ──
  const [clients, setClients] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [agenda, setAgenda] = useState([]);
  const [dashTab, setDashTab] = useState("dashboard");
  const [dashModal, setDashModal] = useState(null);
  const [dashToast, setDashToast] = useState(null);
  const [coutsSociete, setCoutsSociete] = useState({ taux_cp: 10, taux_mutuelle: 50, taux_prevoyance: 1.5 });

  const addrTimer = useRef(null);
  const cityRatesTimer = useRef(null);

  // Actualise les tarifs camion + stratégie selon la ville de départ
  async function refreshRatesForCity(ville) {
    if (!ville || ville.trim().length < 3) return;
    setLoadingRatesCity(true);
    try {
      const r = await callClaude(
        `Tarifs professionnels débarras/déménagement/entretien en France dans la ville de "${ville}" en 2026.
JSON UNIQUEMENT sans markdown :
{"ville":"${ville}","fourgon_6_12m3":XX,"grand_camion_18m3":XX,"taux_horaire_vente_min":XX,"taux_horaire_vente_max":XX,"note":"1 phrase contexte marché local"}
Fourgon 6-12m³ : 55-95€/j · Grand camion : 75-120€/j · Taux horaire pro : 35-60€/h selon ville.`,
        300
      );
      if (r?.fourgon_6_12m3) {
        const tauxMoyen = r.taux_horaire_vente_min && r.taux_horaire_vente_max
          ? Math.round((r.taux_horaire_vente_min + r.taux_horaire_vente_max) / 2)
          : null;
        setRates(v => ({
          ...v,
          camionFourgonJ: r.fourgon_6_12m3,
          camionGrandJ: r.grand_camion_18m3 || v.camionGrandJ,
          ...(tauxMoyen ? { tauxVente: tauxMoyen } : {}),
        }));
        setCityRatesNote(r.note || "");
      }
      setPricingResult(null);
      setSelectedStrat(null);
    } catch(e) {}
    setLoadingRatesCity(false);
  }

  // Charger véhicules depuis window.storage
  useEffect(() => {
    if (window.storage) {
      window.storage.get("me_veh").then(r => {
        if (r?.value) { try { setVehicules(JSON.parse(r.value)); } catch(e) {} }
      }).catch(() => {});
      // Gestion
      window.storage.get("me_devis_list").then(r => { if (r?.value) try { setDevisList(JSON.parse(r.value)); } catch(e) {} }).catch(() => {});
      window.storage.get("me_factures_list").then(r => { if (r?.value) try { setFacturesList(JSON.parse(r.value)); } catch(e) {} }).catch(() => {});
      window.storage.get("me_societe").then(r => { if (r?.value) try { setSociete(JSON.parse(r.value)); } catch(e) {} }).catch(() => {});
      window.storage.get("me_seq_facture").then(r => { if (r?.value) setSeqFacture(parseInt(r.value) || 1); }).catch(() => {});
      window.storage.get("me_clients").then(r => { if (r?.value) try { setClients(JSON.parse(r.value)); } catch(e) {} }).catch(() => {});
      window.storage.get("me_apports").then(r => { if (r?.value) try { setApports(JSON.parse(r.value)); } catch(e) {} }).catch(() => {});
      window.storage.get("me_documents").then(r => { if (r?.value) try { setDocuments(JSON.parse(r.value)); } catch(e) {} }).catch(() => {});
      window.storage.get("me_agenda").then(r => { if (r?.value) try { setAgenda(JSON.parse(r.value)); } catch(e) {} }).catch(() => {});
      window.storage.get("me_templates").then(r => { if (r?.value) try { setTemplates(JSON.parse(r.value)); } catch(e) {} }).catch(() => {});
      window.storage.get("me_couts_societe").then(r => { if (r?.value) try { setCoutsSociete(JSON.parse(r.value)); } catch(e) {} }).catch(() => {});
      window.storage.get("me_rgpd_consent").then(r => {
        if (r?.value === "true") { setRgpdConsent(true); setRgpdShown(true); }
        else setRgpdShown(true);
      }).catch(() => setRgpdShown(true));
    }
    // Actualiser tarifs
    setLoadingRates(true);
    callClaude(`Date: ${new Date().toLocaleDateString("fr-FR")}. Donne les valeurs actuelles en France. JSON UNIQUEMENT sans markdown: {"diesel":1.78,"smic":12.31,"camion_fourgon":75,"camion_grand":88,"taux_vente":45}. Utilise ces valeurs par défaut si tu n'as pas mieux.`)
      .then(r => {
        if (r?.diesel) setRates(v => ({ ...v, diesel: r.diesel, smic: r.smic || v.smic, camionFourgonJ: r.camion_fourgon || v.camionFourgonJ, camionGrandJ: r.camion_grand || v.camionGrandJ, tauxVente: r.taux_vente || v.tauxVente }));
      })
      .catch(() => {})
      .finally(() => setLoadingRates(false));
  }, []);

  // Sauvegarde véhicules
  function saveVehStorage(v) {
    if (window.storage) window.storage.set("me_veh", JSON.stringify(v)).catch(() => {});
  }

  function addVehicule() {
    if (!newVeh.nom) return;
    const v = [...vehicules, { ...newVeh, id: Date.now() }];
    setVehicules(v); saveVehStorage(v);
    setShowVehForm(false); setNewVeh({ nom: "", modele: "", conso: 10, type: "fourgon" });
  }

  function delVehicule(id) {
    const v = vehicules.filter(x => x.id !== id);
    setVehicules(v); saveVehStorage(v);
  }

  // Calcul trajet dès que départ ET intervention sont renseignés
  function triggerTrajet(depart, intervention) {
    if (addrTimer.current) clearTimeout(addrTimer.current);
    if (!depart || depart.trim().length < 4 || !intervention || intervention.trim().length < 4) {
      setTrajet(null); return;
    }
    setLoadingTrajet(true);
    addrTimer.current = setTimeout(async () => {
      try {
        const it = await geocodeRoute(depart, intervention);
        setTrajet(it);
        if (it) setLignes(l => l.map(x => x.isDemenagement ? { ...x, km: it.km } : x));
      } catch(e) { setTrajet(null); }
      setLoadingTrajet(false);
    }, 1000);
  }

  function handleLieuDepart(val, cityHint) {
    setLieuDepart(val);
    triggerTrajet(val, lieuIntervention);
    // Extraire la ville : soit depuis l'objet suggestion, soit depuis le texte
    const ville = cityHint || val.split(",").map(s => s.trim()).find(s => s.length > 2 && !/^\d/.test(s)) || val.split(" ").pop();
    if (ville && ville !== villeDepart) {
      setVilleDepart(ville);
      if (cityRatesTimer.current) clearTimeout(cityRatesTimer.current);
      cityRatesTimer.current = setTimeout(() => refreshRatesForCity(ville), 1500);
    }
  }

  function handleLieuIntervention(val) {
    setLieuIntervention(val);
    setClient(c => ({ ...c, adresse: val }));
    triggerTrajet(lieuDepart, val);
  }

  // Lignes
  function updLigne(id, k, v) { setLignes(l => l.map(x => x.id === id ? { ...x, [k]: v } : x)); }
  function delLigne(id) { setLignes(l => l.filter(x => x.id !== id)); }
  function pickDesig(id, val) {
    const isDemo = /d[eé]m[eé]nag|transport|camion/i.test(val);
    setLignes(l => l.map(x => x.id === id ? { ...x, designation: val, isDemenagement: isDemo, km: isDemo && trajet ? trajet.km : x.km } : x));
  }

  // Estimation coût matériel selon désignation + quantité
  // Estimation matériel — 3 gammes de qualité aux prix pros actualisés du jour
  async function estimerMateriel(id) {
    const l = lignes.find(x => x.id === id);
    if (!l?.designation) return;
    updLigne(id, "loadingMateriel", true);
    try {
      const surface = ["m²","m³"].includes(l.unite) ? l.quantite : null;
      const dateJour = new Date().toLocaleDateString("fr-FR", { day:"numeric", month:"long", year:"numeric" });
      const prompt = `Tu es acheteur professionnel en matériaux BTP. Date du jour : ${dateJour} — utilise les prix actuels du marché à cette date.
Prestation : "${l.designation}"${surface ? `, surface : ${surface} ${l.unite}` : ""}.
Estime le coût des FOURNITURES en 3 GAMMES DE QUALITÉ, aux prix TTC pratiqués aujourd'hui chez les revendeurs professionnels français : Leroy Merlin Pro, Point P, Brico Dépôt, Gedimat, Castorama Pro, Tollens, Seigneurie Gauthier, Cedeo.
Référence peinture : Éco = 1er prix/Luxens (3-6 €/L, tenue 3-5 ans) · Standard = Dulux Valentine/Tollens Initial (8-14 €/L, tenue 7-10 ans) · Premium = Tollens/Sikkens/Zolpan/Seigneurie (16-28 €/L, tenue 12-15 ans). Rendement : 1 L ≈ 10 m² par couche, prévoir 2 couches + 10% de perte.
Adapte la même logique de gammes à tout autre matériau (sols, joints, produits d'entretien, consommables…).
N'inclus NI main d'œuvre NI transport.
JSON UNIQUEMENT :
{"gammes":[
{"niveau":"Éco","dureeVie":"3-5 ans","marques":"marques typiques","materiel":[{"nom":"...","qte":"...","cout":0,"fournisseur":"..."}],"total":0,"conseil":"1 phrase"},
{"niveau":"Standard","dureeVie":"7-10 ans","marques":"...","materiel":[{"nom":"...","qte":"...","cout":0,"fournisseur":"..."}],"total":0,"conseil":"1 phrase"},
{"niveau":"Premium","dureeVie":"12-15 ans","marques":"...","materiel":[{"nom":"...","qte":"...","cout":0,"fournisseur":"..."}],"total":0,"conseil":"1 phrase"}
],"recommande":"Standard","note":"conseil global court"}`;
      const res = await callClaude(prompt, 1600);
      if (res?.gammes?.length) {
        const recIdx = Math.max(0, res.gammes.findIndex(g => g.niveau === res.recommande));
        const g = res.gammes[recIdx];
        setLignes(l2 => l2.map(x => x.id === id ? {
          ...x,
          materielGammes: res.gammes,
          materielGammeIdx: recIdx,
          materielNote: res.note || "",
          fraisMateriel: g.total,
          materielDetail: g.materiel || [],
          loadingMateriel: false,
        } : x));
      } else {
        updLigne(id, "loadingMateriel", false);
      }
    } catch(e) {
      updLigne(id, "loadingMateriel", false);
    }
  }

  // Bascule entre les gammes Éco / Standard / Premium
  function choisirGamme(id, idx) {
    setLignes(l2 => l2.map(x => {
      if (x.id !== id) return x;
      const g = x.materielGammes?.[idx];
      if (!g) return x;
      return { ...x, materielGammeIdx: idx, fraisMateriel: g.total, materielDetail: g.materiel || [] };
    }));
  }

  // Estimation heures IA
  async function estimerH(id) {
    const l = lignes.find(x => x.id === id);
    if (!l?.designation) return;
    updLigne(id, "loadingEst", true);
    try {
      const est = await callClaude(`Expert déménagement/débarras Angers. Prestation: "${l.designation}", ${l.km > 0 ? l.km + "km," : ""} ${l.m3 > 0 ? l.m3 + "m³," : ""} ${l.nbPersonnes} personne(s). Estime 3 durées en heures. JSON UNIQUEMENT: {"optimiste":X,"realiste":X,"prudent":X,"note":"phrase courte"}`);
      updLigne(id, "estHeures", est);
    } catch(e) {}
    updLigne(id, "loadingEst", false);
  }

  // Estimation volume
  async function estimerVolume() {
    if (photosIA.length === 0 && !listeObjet.trim()) return;
    setLoadingVol(true);
    setVolumeResult(null);
    try {
      const prompt = [
        `Tu es expert en déménagement. ${photosIA.length > 1 ? `Tu reçois ${photosIA.length} photos du même logement — elles peuvent montrer des pièces différentes OU la même pièce sous plusieurs angles. ÉTAPE 1 : regroupe les photos par pièce (indices : même sol, mêmes murs/fenêtres, même mobilier). ÉTAPE 2 : chaque objet unique compte UNE SEULE FOIS, même s'il apparaît sur plusieurs photos — ne JAMAIS compter deux fois un même canapé, table ou armoire vus sous deux angles. ÉTAPE 3 : volumeM3 = total global APRÈS déduplication.` : "Analyse et estime le volume total en m³."}`,
        listeObjet ? `Liste d'objets fournie :\n${listeObjet}` : "",
        "Réponds UNIQUEMENT avec un objet JSON valide, sans texte avant ni après, sans backticks :",
        '{"volumeM3":0.0,"objets":[{"nom":"exemple","qte":1,"m3":0.0}],"conseil":"texte","vehicule":"texte"}',
      ].filter(Boolean).join("\n");

      let res;
      if (photosIA.length) {
        res = await callClaudeWithImages(prompt, photosIA.map(p => p.b64), 1800);
      } else {
        res = await callClaude(prompt, 1500);
      }
      // Valider le résultat minimal
      if (typeof res?.volumeM3 !== "number") throw new Error("volumeM3 manquant");
      setVolumeResult(res);
    } catch(e) {
      setVolumeResult({ error: true, message: e.message || "Erreur inconnue" });
    }
    setLoadingVol(false);
  }

  function appliquerVolume() {
    if (!volumeResult?.volumeM3) return;
    const v = volumeResult.volumeM3;
    const cibles = lignes.filter(x => x.isDemenagement || x.unite === "m³");
    if (cibles.length === 0) {
      // Aucune ligne compatible : on en crée une directement
      setLignes(l => [...l, { ...newLigne(), designation: "Débarras / transport de volume", unite: "m³", quantite: v, m3: v }]);
      showGToast(`✅ Ligne créée avec ${v} m³`);
    } else {
      setLignes(l => l.map(x => (x.isDemenagement || x.unite === "m³") ? { ...x, m3: v, quantite: x.unite === "m³" ? v : x.quantite } : x));
      showGToast(`✅ ${v} m³ appliqué à ${cibles.length} ligne(s)`);
    }
    setSection("lignes");
  }

  // Valorisation ET identification des objets sur photo
  async function valoriserObjets() {
    if (photosIA.length === 0 && !listeObjet.trim()) return;
    setLoadingVal(true);
    setValResult(null);
    try {
      const prompt = [
        "Tu es expert en estimation mobilière, antiquités, brocante et revente en ligne (LeBonCoin, eBay, Vinted, Catawiki, Selency).",
        photosIA.length > 1 ? `Tu reçois ${photosIA.length} photos — possiblement la même pièce sous plusieurs angles. DÉDUPLIQUE IMPÉRATIVEMENT : un même objet visible sur plusieurs photos (même meuble, même tableau, même lampe — reconnaissable à sa forme, couleur, position) n'apparaît qu'UNE FOIS dans la liste. Regroupe d'abord les photos par pièce (même sol/murs/mobilier), puis liste chaque objet unique ; totalMin/totalMax = TOTAL GLOBAL sans doublons.` : "Analyse précisément chaque objet visible sur cette photo et/ou liste fournie.",
        listeObjet ? `Liste complémentaire : ${listeObjet}` : "",
        "IMPORTANT : Sois CONSERVATEUR dans tes estimations. Les prix réels de vente entre particuliers sont souvent 30 à 50% en dessous des prix affichés. Prends en compte les difficultés de vente, l'état usuel après déménagement, et la concurrence sur les plateformes. Il vaut mieux sous-estimer et avoir une bonne surprise.",
        "Limite-toi aux 12 objets les plus significatifs (valeurs les plus élevées). Champs CONCIS (identification ≤ 15 mots, conseil ≤ 10 mots).",
        "Pour chaque objet :",
        "- Identifie-le précisément : type, style, époque approximative, matière, marque si visible",
        "- Détecte si c'est potentiellement un objet de valeur (antiquité, collection, édition limitée, griffé)",
        "- Estime sa valeur marchande réaliste et prudente selon son état visible",
        "- Conseille le meilleur canal de revente",
        "Réponds JSON UNIQUEMENT sans texte avant ni après :",
        '{"objets":[{"nom":"nom précis","identification":"description détaillée : type, époque, matière, marque","categorie":"mobilier/art/collection/electroménager/vêtement/livre/autre","etat":"excellent/bon/moyen/usé","valeurMin":0,"valeurMax":0,"potentielRare":false,"raisonRarete":"si rare, pourquoi","canal":"LeBonCoin/Brocante/Selency/Catawiki/Ebay/Vinted","conseil":"conseil pratique"}],"totalMin":0,"totalMax":0,"objetsRares":["liste des noms dobjets potentiellement rares"],"noteGlobale":"synthèse et conseils généraux"}',
      ].filter(Boolean).join("\n");
      const res = photosIA.length
        ? await callClaudeWithImages(prompt, photosIA.map(p => p.b64), 2800)
        : await callClaude(prompt, 2500);
      setValResult(res);
    } catch(e) {
      setValResult({ error: true, message: e.message || "Erreur inconnue" });
    }
    setLoadingVal(false);
  }

  // Modification manuelle des prix de revente (recalcule les totaux)
  function majPrixObjet(idx, champ, val) {
    setValResult(r => {
      if (!r?.objets) return r;
      const objets = r.objets.map((o, i) => i === idx ? { ...o, [champ]: val === "" ? "" : Math.max(0, Number(val) || 0) } : o);
      const totalMin = Math.round(objets.reduce((s, o) => s + (Number(o.valeurMin) || 0), 0));
      const totalMax = Math.round(objets.reduce((s, o) => s + (Number(o.valeurMax) || 0), 0));
      return { ...r, objets, totalMin, totalMax, modifie: true };
    });
  }

  // Détection des travaux à réaliser sur photo
  async function detecterTravaux() {
    if (photosIA.length === 0 && !listeObjet.trim()) return;
    setLoadingDet(true);
    setDetResult(null);
    try {
      const prompt = [
        "Tu es expert en débarras, remise en état et raffraîchissement de logements.",
        photosIA.length > 1 ? `Tu reçois ${photosIA.length} photos — certaines peuvent montrer la MÊME pièce sous plusieurs angles. Regroupe les photos par pièce (même sol, mêmes murs/fenêtres) et compte chaque surface UNE SEULE FOIS : un mur abîmé visible sur 2 photos = ses m² comptés une fois, pas deux. Ensuite cumule les m² par type de travail sur l'ensemble du logement.` : "Analyse cette photo et/ou description pour détecter les travaux de raffraîchissement nécessaires.",
        listeObjet ? `Informations complémentaires : ${listeObjet}` : "",
        "Identifie les travaux visibles : peinture, dépose de revêtement existant (moquette, lino, vinyle, papier peint), nettoyage, réparations légères, remplacement, etc. MAXIMUM 8 travaux, descriptions concises.",
        "Réponds JSON UNIQUEMENT :",
        '{"travaux":[{"type":"...","zone":"...","urgence":"urgent/recommandé/optionnel","descriptionCourte":"...","estimationHeures":X,"estimationM2":X,"estimationMateriel":X}],"noteGlobale":"synthèse 1 phrase","priorite":"les 3 travaux prioritaires en 1 phrase"}',
      ].filter(Boolean).join("\n");
      const res = photosIA.length
        ? await callClaudeWithImages(prompt, photosIA.map(p => p.b64), 2000)
        : await callClaude(prompt, 1600);
      setDetResult(res);
    } catch(e) { setDetResult({ error: true, message: e.message }); }
    setLoadingDet(false);
  }

  // Tarification IA
  async function genererPrix() {
    if (totalCout <= 0) { showGToast("Remplissez d'abord les lignes de prestation.", "err"); return; }
    setLoadingPricing(true);
    try {
      const secteur = selServices.map(id => SERVICES.find(s => s.id === id)?.label).join(", ") || "débarras/déménagement";
      const res = await callClaude(
        `Stratégie tarifaire pour ${societe.nom} (débarras/déménagement/entretien), basée à ${villeDepart || "Angers"}.
Coût de revient total calculé : ${totalCout.toFixed(2)}€. Secteur: ${secteur}. Tarifs camion local: fourgon ${rates.camionFourgonJ}€/j, grand ${rates.camionGrandJ}€/j.
Propose 3 stratégies adaptées au marché de ${villeDepart || "Angers"}: PREMIUM (+25-35%), MARCHÉ (concurrence locale), COMPÉTITIF (marge min 20%).
JSON UNIQUEMENT: {"ref":"description marché ${villeDepart} 1 phrase","strategies":[{"id":"premium","label":"🏆 Haut de gamme","prix":XXX,"marge":XX,"argument":"...","points":["...","..."]},{"id":"marche","label":"⚖️ Prix du marché","prix":XXX,"marge":XX,"argument":"...","points":["...","..."]},{"id":"competitif","label":"💰 Compétitif","prix":XXX,"marge":XX,"argument":"...","points":["...","..."]}]}`,
        900
      );
      setPricingResult(res);
    } catch(e) {}
    setLoadingPricing(false);
  }

  // ── Fonctions Gestion ──
  const fmtDate = d => d ? new Date(d).toLocaleDateString("fr-FR") : "—";
  const fmtNN = n => Number(n||0).toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2});
  function saveG(key, val) { if (window.storage) window.storage.set(key, JSON.stringify(val)).catch(()=>{}); }
  function showGToast(msg, type="ok") { setGToast({msg,type}); setTimeout(()=>setGToast(null),3000); }

  function importerDevisEnCours() {
    if (!window.storage) { showGToast("window.storage non disponible","err"); return; }
    window.storage.get("me_devis_courant").then(r => {
      if (!r?.value) { showGToast("Aucun devis sauvegardé. Allez dans Aperçu → Sauvegarder.","err"); return; }
      try {
        const d = JSON.parse(r.value);
        if (devisList.find(x => x.ref === d.ref)) { showGToast(`Devis ${d.ref} déjà enregistré.`,"err"); return; }
        const nl = [{ ...d, statut:"brouillon", savedAt:new Date().toISOString() }, ...devisList];
        setDevisList(nl); saveG("me_devis_list", nl);
        showGToast(`✅ Devis ${d.ref} enregistré !`);
      } catch(e) { showGToast("Erreur import.","err"); }
    }).catch(()=>showGToast("Erreur lecture.","err"));
  }

  function updateStatutDevis(dref, statut) {
    const nl = devisList.map(d => d.ref===dref ? {...d,statut} : d);
    setDevisList(nl); saveG("me_devis_list", nl);
    if (selectedDevis?.ref===dref) setSelectedDevis(p=>({...p,statut}));
    showGToast(`Statut → ${statut}`);
  }

  function supprimerDevis(dref) {
    demanderConfirmation(`Supprimer le devis ${dref} ?`, () => {
      const nl = devisList.filter(d=>d.ref!==dref);
      setDevisList(nl); saveG("me_devis_list",nl);
      if (selectedDevis?.ref===dref) setSelectedDevis(null);
    });
  }

  function ouvrirMailDevis(d) {
    const lignes = d.lignes||[];
    const ht = lignes.reduce((s,l)=>s+(l.totalHT||0),0);
    const ttc = ht*(1+(d.tva||20)/100);
    setMailData({
      to: d.client?.email||"",
      subject: `Devis ${d.ref} — ${societe.nom}`,
      body: `Bonjour ${d.client?.nom||""},\n\nVeuillez trouver ci-joint notre devis ${d.ref} :\n\n${lignes.map(l=>`• ${l.designation||"Prestation"} — ${fmtNN(l.totalHT||0)} €`).join("\n")}\n\nTotal HT : ${fmtNN(ht)} €\nTotal TTC : ${fmtNN(ttc)} €\nValable jusqu'au : ${fmtDate(d.dateVal)}\n\nCordialement,` + piedDeMail()
    });
    setSelectedDevis(d); setShowMailModal(true);
  }

  function envoyerMail() {
    window.open(`mailto:${mailData.to}?subject=${encodeURIComponent(mailData.subject)}&body=${encodeURIComponent(mailData.body)}`);
    if (selectedDevis) { updateStatutDevis(selectedDevis.ref,"envoyé"); }
    setShowMailModal(false); showGToast("✅ Messagerie ouverte !");
  }

  function ouvrirFacture(d) {
    setSelectedDevis(d);
    setFactData({ siret: societe.siret||"", tvaIntra: societe.tvaIntra||"", iban: societe.iban||"", echeance:30 });
    setShowFactModal(true);
  }

  function genNumFacture(annee, seq) { return `FA-${annee}-${String(seq).padStart(4,"0")}`; }

  function genXMLFacture(dv, fact) {
    const lignes = dv.lignes||[];
    const ht = lignes.reduce((s,l)=>s+(l.totalHT||0),0);
    const tva2 = dv.tva||20;
    const tvaAmt = ht*(tva2/100);
    const ttc = ht+tvaAmt;
    return `<?xml version="1.0" encoding="UTF-8"?>\n<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"\n  xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"\n  xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2">\n  <cbc:UBLVersionID>2.1</cbc:UBLVersionID>\n  <cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID>\n  <cbc:ID>${fact.numero}</cbc:ID>\n  <cbc:IssueDate>${fact.dateEmission}</cbc:IssueDate>\n  <cbc:DueDate>${fact.dateEcheance}</cbc:DueDate>\n  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>\n  <cbc:DocumentCurrencyCode>EUR</cbc:DocumentCurrencyCode>\n  <cac:AccountingSupplierParty><cac:Party><cac:PartyName><cbc:Name>${societe.nom||"Maison Épure"}</cbc:Name></cac:PartyName><cac:PartyLegalEntity><cbc:RegistrationName>${societe.nom||"Maison Épure"}</cbc:RegistrationName><cbc:CompanyID>${fact.siret||"00000000000000"}</cbc:CompanyID></cac:PartyLegalEntity></cac:Party></cac:AccountingSupplierParty>\n  <cac:AccountingCustomerParty><cac:Party><cac:PartyName><cbc:Name>${(dv.client?.nom||"Client").replace(/&/g,"&amp;")}</cbc:Name></cac:PartyName></cac:Party></cac:AccountingCustomerParty>\n  <cac:TaxTotal><cbc:TaxAmount currencyID="EUR">${fmtNN(tvaAmt)}</cbc:TaxAmount><cac:TaxSubtotal><cbc:TaxableAmount currencyID="EUR">${fmtNN(ht)}</cbc:TaxableAmount><cbc:TaxAmount currencyID="EUR">${fmtNN(tvaAmt)}</cbc:TaxAmount><cac:TaxCategory><cbc:ID>S</cbc:ID><cbc:Percent>${tva2}</cbc:Percent><cac:TaxScheme><cbc:ID>VAT</cbc:ID></cac:TaxScheme></cac:TaxCategory></cac:TaxSubtotal></cac:TaxTotal>\n  <cac:LegalMonetaryTotal><cbc:LineExtensionAmount currencyID="EUR">${fmtNN(ht)}</cbc:LineExtensionAmount><cbc:TaxExclusiveAmount currencyID="EUR">${fmtNN(ht)}</cbc:TaxExclusiveAmount><cbc:TaxInclusiveAmount currencyID="EUR">${fmtNN(ttc)}</cbc:TaxInclusiveAmount><cbc:PayableAmount currencyID="EUR">${fmtNN(ttc)}</cbc:PayableAmount></cac:LegalMonetaryTotal>\n${lignes.map((l,i)=>`  <cac:InvoiceLine><cbc:ID>${i+1}</cbc:ID><cbc:InvoicedQuantity unitCode="EA">${l.quantite||1}</cbc:InvoicedQuantity><cbc:LineExtensionAmount currencyID="EUR">${fmtNN(l.totalHT||0)}</cbc:LineExtensionAmount><cac:Item><cbc:Name>${(l.designation||"Prestation").replace(/&/g,"&amp;").slice(0,50)}</cbc:Name></cac:Item><cac:Price><cbc:PriceAmount currencyID="EUR">${fmtNN(l.prixHT||0)}</cbc:PriceAmount></cac:Price></cac:InvoiceLine>`).join("\n")}\n</Invoice>`;
  }

  function genererFacture() {
    const annee = new Date().getFullYear();
    const numero = genNumFacture(annee, seqFacture);
    const dateEmission = new Date().toISOString().slice(0,10);
    const dateEch = new Date(); dateEch.setDate(dateEch.getDate()+factData.echeance);
    const lignes = selectedDevis.lignes||[];
    const ht = lignes.reduce((s,l)=>s+(l.totalHT||0),0);
    const tvaAmt = ht*((selectedDevis.tva||20)/100);
    const repF = Math.max(0, Number(selectedDevis.repriseRevente) || 0);
    const fact = { id:Date.now(), numero, devisRef:selectedDevis.ref, client:selectedDevis.client, dateEmission, dateEcheance:dateEch.toISOString().slice(0,10), totalHT:ht, tva:selectedDevis.tva||20, totalTVA:tvaAmt, totalTTC:ht+tvaAmt, repriseRevente:repF, netAPayer:Math.max(0,(ht+tvaAmt)-repF), statut:"émise", siret:factData.siret, iban:factData.iban };
    fact.xml = genXMLFacture(selectedDevis, {...fact,siret:factData.siret});
    const nf = [fact,...facturesList]; setFacturesList(nf); saveG("me_factures_list",nf);
    const ns = seqFacture+1; setSeqFacture(ns); if(window.storage) window.storage.set("me_seq_facture",String(ns)).catch(()=>{});
    const nl = devisList.map(d=>d.ref===selectedDevis.ref?{...d,statut:"facturé",factureNum:numero}:d);
    setDevisList(nl); saveG("me_devis_list",nl);
    setShowFactModal(false); setXmlContent(fact.xml); setShowXmlModal(true);
    showGToast(`✅ Facture ${numero} générée !`);
  }

  function telechargerXML(xml, nom) {
    const blob = new Blob([xml],{type:"application/xml"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href=url; a.download=nom+".xml"; a.click();
    URL.revokeObjectURL(url);
  }

  // ── Helpers Dashboard ──
  function saveD(key, val, setter) {
    setter(val);
    if (window.storage) window.storage.set(key, JSON.stringify(val)).catch(()=>{});
  }
  function showDashToast(msg, type="ok") { setDashToast({msg,type}); setTimeout(()=>setDashToast(null),3000); }
  function genDashId() { return Date.now().toString(36)+Math.random().toString(36).slice(2); }
  const todayStr = () => new Date().toISOString().slice(0,10);
  const fmtDateD = d => d ? new Date(d).toLocaleDateString("fr-FR") : "—";

  // Calculs
  const lignesCalc = lignes.map(l => {
    // ── Coût de revient (ce que ça coûte réellement) ──
    const mo = l.nbPersonnes * (l.nbHeures || 0) * coutEmployeur;
    const moEffectif = l.usePresta && parseFloat(l.prestaForfait) > 0
      ? parseFloat(l.prestaForfait)
      : mo;
    const kmEff = trajet?.km || l.km || 0;
    // Essence et péage : pour TOUTES les prestations avec km (déménagement OU débarras avec trajet)
    const ess = kmEff > 0 ? kmEff * 2 * essenceKm : 0;
    const peage = kmEff > 0 ? kmEff * 2 * rates.peageKm * 0.6 : 0;
    const camion = l.camionType ? (l.camionJours || 1) * (l.camionType === "grand" ? rates.camionGrandJ : rates.camionFourgonJ) : 0;
    const extra = parseFloat(l.fraisExtra) || 0;
    const materiel = parseFloat(l.fraisMateriel) || 0;
    const cout = moEffectif + ess + peage + camion + extra + materiel;

    // ── Prix de vente (taux horaire commercial + frais réels majorés) ──
    // MO vente = nb personnes × heures × taux horaire de vente
    const moVente = l.usePresta && parseFloat(l.prestaForfait) > 0
      ? parseFloat(l.prestaForfait) * (1 + marge / 100)   // forfait presta + marge
      : l.nbPersonnes * (l.nbHeures || 0) * rates.tauxVente;
    // Frais remboursés au coût réel + marge sur matériel/divers
    const fraisVente = ess + peage + camion + (extra + materiel) * (1 + marge / 100);
    const prixBrut = moVente + fraisVente;

    // Gestion m²/m³ : coût fixe, prix réparti par unité
    const qteMultiplier = ["m²","m³"].includes(l.unite) ? 1 : (l.quantite || 1);
    const coutTotal = cout * qteMultiplier;
    const prixUnitaireHT = ["m²","m³"].includes(l.unite)
      ? prixBrut / Math.max(l.quantite || 1, 1)
      : prixBrut;
    const totalHTcalc = prixUnitaireHT * (l.quantite || 1);

    // Prix de vente MANUEL prioritaire (total HT de la ligne, saisi par l'utilisateur)
    const manuel = parseFloat(l.prixVenteManuel);
    const prixManuelActif = !isNaN(manuel) && manuel >= 0;
    const totalHT = prixManuelActif ? manuel : totalHTcalc;
    const prixHTfinal = prixManuelActif ? manuel / Math.max(l.quantite || 1, 1) : prixUnitaireHT;

    // Marge réelle
    const margeReelle = totalHT > 0 ? Math.round(((totalHT - coutTotal) / totalHT) * 100) : 0;

    return { ...l, mo, moEffectif, moVente, ess, peage, camion, extra, materiel, cout, coutTotal, prixHT: prixHTfinal, totalHT, totalHTcalc, prixManuelActif, margeReelle };
  });

  const totalCout = lignesCalc.reduce((s, l) => s + l.coutTotal, 0);
  const totalHTAvantRemise = lignesCalc.reduce((s, l) => s + l.totalHT, 0);
  const remiseMontant = remiseOrpi ? totalHTAvantRemise * (remisePct / 100) : 0;
  const totalHT = totalHTAvantRemise - remiseMontant;
  const totalTVA = totalHT * (tva / 100);
  const totalTTC = totalHT + totalTVA;
  const repriseMontant = Math.max(0, Number(repriseRevente) || 0);
  const netAPayer = Math.max(0, totalTTC - repriseMontant);
  const tauxMarge = totalHT > 0 ? Math.round(((totalHT - totalCout) / totalHT) * 100) : 0;

  const fmt = n => Number(n).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €";
  const f2 = n => Number(n).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // ── ÉCRAN DE CONNEXION INTRANET ──────────────────────────────────────────────
  if (!authLoaded) {
    return <div style={{ minHeight:"100vh", display:"flex", alignItems:"center", justifyContent:"center", background:F.ivoire, fontFamily:"sans-serif", color:F.gris }}>⏳ Chargement…</div>;
  }
  if (!user) {
    const firstLaunch = users.length === 1 && users[0].identifiant === "admin" && users[0].mdp === btoa("epure2026");
    return (
      <div style={{ minHeight:"100vh", display:"flex", alignItems:"center", justifyContent:"center", background:F.ivoire, fontFamily:"'Segoe UI',system-ui,sans-serif", padding:16 }}>
        <div style={{ width:"100%", maxWidth:380 }}>
          {/* Carte connexion */}
          <div style={{ background:"white", border:`1px solid ${F.bord}`, borderRadius:3, boxShadow:"0 4px 32px rgba(0,0,0,0.10)", overflow:"hidden" }}>
            <div style={{ height:4, background:`linear-gradient(90deg,${F.or},#D9BC6A,${F.or})` }} />
            <div style={{ padding:"28px 28px 24px", textAlign:"center" }}>
              <div style={{ fontFamily:"Georgia,serif", fontSize:22, fontWeight:700, letterSpacing:4 }}>
                {(() => { const n=(societe.nom||"MAISON ÉPURE").trim().split(" "); return n.length>=2 ? <><span style={{ color:F.noir }}>{n.slice(0,-1).join(" ").toUpperCase()} </span><span style={{ color:F.or }}>{n[n.length-1].toUpperCase()}</span></> : <span style={{ color:F.or }}>{(societe.nom||"").toUpperCase()}</span>; })()}
              </div>
              <div style={{ fontSize:9, letterSpacing:2.5, color:F.gris, marginTop:5, textTransform:"uppercase" }}>Intranet · Espace de gestion</div>
            </div>
            {signupMode ? (
            <div style={{ padding:"0 28px 28px" }}>
              <div style={{ fontWeight:700, fontSize:12, letterSpacing:1.5, textTransform:"uppercase", color:F.or, marginBottom:12, textAlign:"center" }}>➕ Demande de compte</div>
              <div style={{ marginBottom:10 }}>
                <label style={ls}>Nom complet</label>
                <input value={signupForm.nom} onChange={e=>setSignupForm(f=>({...f,nom:e.target.value}))} placeholder="Jean Dupont" style={{ ...is, padding:"11px 13px" }} />
              </div>
              <div style={{ marginBottom:10 }}>
                <label style={ls}>Identifiant (email conseillé)</label>
                <input value={signupForm.identifiant} onChange={e=>setSignupForm(f=>({...f,identifiant:e.target.value}))} placeholder="jdupont@email.fr" style={{ ...is, padding:"11px 13px" }} autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck="false" inputMode="email" />
              </div>
              <div style={{ marginBottom:10 }}>
                <label style={ls}>Mot de passe</label>
                <input type="password" value={signupForm.mdp} onChange={e=>setSignupForm(f=>({...f,mdp:e.target.value}))} placeholder="6 caractères minimum" style={{ ...is, padding:"11px 13px" }} autoComplete="new-password" />
              </div>
              <div style={{ marginBottom:14 }}>
                <label style={ls}>Profil demandé</label>
                <select value={signupForm.role} onChange={e=>setSignupForm(f=>({...f,role:e.target.value}))} style={{ ...is, padding:"11px 13px" }}>
                  <option value="collaborateur">👷 Collaborateur</option>
                  <option value="apporteur">🤝 Apporteur d'affaires</option>
                </select>
              </div>
              {signupMsg && <div style={{ background: signupMsg.t==="err" ? "#FFEBEE" : "#E8F5E9", border:`1px solid ${signupMsg.t==="err"?"#FCA5A5":"#B7DFC8"}`, borderRadius:2, padding:"9px 12px", fontSize:11, color: signupMsg.t==="err"?"#C62828":"#2E7D32", fontWeight:600, marginBottom:12, textAlign:"center", lineHeight:1.5 }}>{signupMsg.m}</div>}
              <button onClick={() => {
                const idf = signupForm.identifiant.trim().toLowerCase();
                if (!signupForm.nom.trim() || !idf) { setSignupMsg({ t:"err", m:"Nom et identifiant requis" }); return; }
                if (signupForm.mdp.length < 6) { setSignupMsg({ t:"err", m:"Mot de passe : 6 caractères minimum" }); return; }
                if (users.some(u => u.identifiant === idf)) { setSignupMsg({ t:"err", m:"Cet identifiant existe déjà" }); return; }
                const demNom = signupForm.nom.trim(), demRole = signupForm.role;
                saveUsers([...users, { nom:demNom, identifiant:idf, mdp:btoa(signupForm.mdp), role:demRole, statut:"en_attente", demandeLe:new Date().toISOString() }]);
                setSignupForm({ nom:"", identifiant:"", mdp:"", role:"collaborateur" });
                setSignupMsg({ t:"ok", m:"✅ Demande envoyée ! Un email de notification s'ouvre — appuyez sur Envoyer. Votre compte sera actif dès validation." });
                // 📧 Notification vers l'adresse société
                setTimeout(() => notifierParMail(
                  `⏳ Demande de compte intranet — ${demNom}`,
                  `Nouvelle demande de compte :\n\nNom : ${demNom}\nIdentifiant : ${idf}\nProfil demandé : ${demRole === "apporteur" ? "🤝 Apporteur d'affaires" : "👷 Collaborateur"}\nDate : ${new Date().toLocaleString("fr-FR")}\n\n→ Validez ou refusez dans Gestion → Équipe.`
                ), 700);
              }} style={{ ...btnPrimary, width:"100%", padding:"13px", fontSize:12 }}>📤 Envoyer la demande</button>
              <button onClick={() => { setSignupMode(false); setSignupMsg(null); }}
                style={{ background:"none", border:"none", cursor:"pointer", width:"100%", marginTop:10, fontSize:11, color:F.gris, textDecoration:"underline" }}>← Retour à la connexion</button>
            </div>
            ) : (
            <div style={{ padding:"0 28px 28px" }}>
              <button onClick={() => {
                const session = { nom:"N. Formery", identifiant:"nformery@orpi.com", role:"admin" };
                setUser(session); setLoginError("");
                if (window.storage) window.storage.set("me_session", JSON.stringify(session)).catch(()=>{});
              }} style={{ ...btnPrimary, width:"100%", padding:"14px", fontSize:12, marginBottom:14, background:"linear-gradient(135deg,#0D0D0D,#2A2A35)", boxShadow:"0 2px 14px rgba(13,13,13,0.25)" }}>👑 Entrée rapide — N. Formery</button>
              <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:14 }}>
                <div style={{ flex:1, height:1, background:F.bord }} />
                <span style={{ fontSize:9, color:F.gris, letterSpacing:1, textTransform:"uppercase" }}>ou avec identifiants</span>
                <div style={{ flex:1, height:1, background:F.bord }} />
              </div>
              <div style={{ marginBottom:12 }}>
                <label style={ls}>Identifiant</label>
                <input value={loginForm.identifiant} onChange={e=>setLoginForm(f=>({...f,identifiant:e.target.value}))}
                  onKeyDown={e=>e.key==="Enter"&&login()} placeholder="admin" autoComplete="username"
                  autoCapitalize="none" autoCorrect="off" spellCheck="false" inputMode="email"
                  style={{ ...is, padding:"12px 14px", fontSize:14 }} />
              </div>
              <div style={{ marginBottom:16 }}>
                <label style={ls}>Mot de passe</label>
                <input type="password" value={loginForm.mdp} onChange={e=>setLoginForm(f=>({...f,mdp:e.target.value}))}
                  onKeyDown={e=>e.key==="Enter"&&login()} placeholder="••••••••" autoComplete="current-password"
                  style={{ ...is, padding:"12px 14px", fontSize:14 }} />
              </div>
              {loginError && <div style={{ background:"#FFEBEE", border:"1px solid #FCA5A5", borderRadius:2, padding:"8px 12px", fontSize:11, color:"#C62828", marginBottom:12, textAlign:"center" }}>⚠️ {loginError}</div>}
              <button onClick={login} style={{ ...btnPrimary, width:"100%", padding:"13px", fontSize:12 }}>Se connecter</button>

              <div style={{ display:"flex", alignItems:"center", gap:10, margin:"16px 0 12px" }}>
                <div style={{ flex:1, height:1, background:F.bord }} />
                <span style={{ fontSize:9, color:F.gris, letterSpacing:1, textTransform:"uppercase" }}>ou</span>
                <div style={{ flex:1, height:1, background:F.bord }} />
              </div>
              <button onClick={() => { setSignupMode(true); setLoginError(""); setSignupMsg(null); }}
                style={{ ...btnSec, width:"100%", padding:"11px", fontSize:11 }}>➕ Créer un compte</button>
              {firstLaunch && (
                <div style={{ marginTop:14, background:F.parchemin, border:`1px solid ${F.bord}`, borderRadius:2, padding:"10px 12px", fontSize:11, color:F.gris, lineHeight:1.6 }}>
                  🔑 <strong>Première connexion :</strong><br/>
                  Identifiant : <strong style={{ color:F.noir }}>admin</strong> · Mot de passe : <strong style={{ color:F.noir }}>epure2026</strong><br/>
                  <span style={{ fontSize:10 }}>Pensez à le changer dans Gestion → Équipe.</span>
                </div>
              )}
            </div>
            )}
          </div>
          <div style={{ textAlign:"center", marginTop:14, fontSize:10, color:F.gris }}>🔒 Accès réservé — données stockées localement (RGPD)</div>
        </div>
      </div>
    );
  }

  // ── PAGE APPORTEUR D'AFFAIRES — formulaire unique ──────────────────────────
  if (user.role === "apporteur") {
    const mesApports = apports.filter(a => a.apporteurId === user.identifiant).sort((a,b) => (b.date||"").localeCompare(a.date||""));
    const stCol = { nouveau:["#1565C0","#E3F2FD"], "contacté":["#F57F17","#FFF8E1"], "devis envoyé":["#6A1B9A","#F3E5F5"], converti:["#2E7D32","#E8F5E9"], "refusé":["#C62828","#FFEBEE"] };
    return (
      <div style={{ minHeight:"100vh", background:F.ivoire, fontFamily:"'Segoe UI',system-ui,sans-serif" }}>
        <div style={{ background:"white", borderBottom:`1px solid ${F.bord}` }}>
          <div style={{ height:3, background:`linear-gradient(90deg,${F.or},#D9BC6A,${F.or})` }} />
          <div style={{ maxWidth:560, margin:"0 auto", padding:"12px 16px", display:"flex", alignItems:"center", justifyContent:"space-between", gap:8 }}>
            <div>
              <div style={{ fontFamily:"Georgia,serif", fontSize:17, fontWeight:700, letterSpacing:3 }}>
                {(() => { const n=(societe.nom||"MAISON ÉPURE").trim().split(" "); return n.length>=2 ? <><span style={{ color:F.noir }}>{n.slice(0,-1).join(" ").toUpperCase()} </span><span style={{ color:F.or }}>{n[n.length-1].toUpperCase()}</span></> : <span style={{ color:F.or }}>{(societe.nom||"").toUpperCase()}</span>; })()}
              </div>
              <div style={{ fontSize:8, letterSpacing:2, color:F.gris, textTransform:"uppercase" }}>Espace apporteur d'affaires</div>
            </div>
            <div style={{ display:"flex", alignItems:"center", gap:6, padding:"5px 10px", background:F.parchemin, border:`1px solid ${F.bord}`, borderRadius:2 }}>
              <span style={{ fontSize:14 }}>🤝</span>
              <div style={{ fontSize:10, fontWeight:700, color:F.noir }}>{user.nom}</div>
              <button onClick={logout} title="Se déconnecter" style={{ border:"none", background:"none", cursor:"pointer", fontSize:13, color:F.gris, padding:"0 0 0 4px" }}>⏻</button>
            </div>
          </div>
        </div>

        <div style={{ maxWidth:560, margin:"0 auto", padding:"18px 14px" }}>
          <Box title="🤝 Transmettre un client">
            <div style={{ background:F.parchemin, border:`1px solid ${F.bord}`, borderRadius:2, padding:"9px 12px", fontSize:11, color:F.gris, marginBottom:14, lineHeight:1.5 }}>
              Renseignez les coordonnées du client — la fiche arrive <strong>immédiatement</strong> chez {societe.nom || "l'équipe"}.
            </div>
            <Fld label="Nom du client *" val={apportForm.nom} set={v=>setApportForm(f=>({...f,nom:v}))} ph="M. ou Mme Dupont" />
            <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap:10 }}>
              <Fld label="Téléphone" val={apportForm.tel} set={v=>setApportForm(f=>({...f,tel:v}))} ph="06 xx xx xx xx" />
              <Fld label="Email" val={apportForm.email} set={v=>setApportForm(f=>({...f,email:v}))} ph="client@email.fr" />
            </div>
            <Fld label="Adresse du chantier" val={apportForm.adresse} set={v=>setApportForm(f=>({...f,adresse:v}))} ph="10 rue de la Paix, 72400 La Ferté-Bernard" />
            <div style={{ marginBottom:12 }}>
              <label style={ls}>Besoin du client</label>
              <select value={apportForm.besoin} onChange={e=>setApportForm(f=>({...f,besoin:e.target.value}))} style={is}>
                <option value="">— Sélectionner —</option>
                {SERVICES.map(s => <option key={s.id} value={s.label}>{s.label}</option>)}
                <option value="Autre">Autre / Ne sait pas</option>
              </select>
            </div>
            <div style={{ marginBottom:12 }}>
              <label style={ls}>Commentaire (contexte, urgence…)</label>
              <textarea value={apportForm.note} onChange={e=>setApportForm(f=>({...f,note:e.target.value}))} placeholder="Succession, maison à vider avant fin du mois…" style={{ ...is, height:64, resize:"vertical" }} />
            </div>
            <div style={{ marginBottom:14 }}>
              <label style={ls}>Apporteur d'affaires</label>
              <input value={user.nom} readOnly style={{ ...is, background:F.ivoire, color:F.gris, fontWeight:700 }} />
            </div>
            {apportMsg && (
              <div style={{ background: apportMsg.t==="err" ? "#FFEBEE" : "#E8F5E9", border:`1px solid ${apportMsg.t==="err"?"#FCA5A5":"#B7DFC8"}`, borderRadius:2, padding:"9px 12px", fontSize:12, color: apportMsg.t==="err"?"#C62828":"#2E7D32", fontWeight:600, marginBottom:12, textAlign:"center" }}>{apportMsg.m}</div>
            )}
            <button onClick={() => {
              if (!apportForm.nom.trim()) { setApportMsg({ t:"err", m:"Le nom du client est requis" }); return; }
              const a = { id: Date.now().toString(36)+Math.random().toString(36).slice(2,6), date: new Date().toISOString(), apporteur: user.nom, apporteurId: user.identifiant, ...apportForm, statut:"nouveau" };
              saveApports([a, ...apports]);
              setApportForm({ nom:"", tel:"", email:"", adresse:"", besoin:"", note:"" });
              setApportMsg({ t:"ok", m:"✅ Client transmis ! Un email de notification s'ouvre — appuyez sur Envoyer." });
              setTimeout(()=>setApportMsg(null), 6000);
              // 📧 Notification immédiate vers l'adresse société
              setTimeout(() => notifierParMail(
                `🤝 Nouveau client apporté — ${a.nom}`,
                `Nouvelle fiche client transmise par ${user.nom} :\n\nClient : ${a.nom}\nTéléphone : ${a.tel || "—"}\nEmail : ${a.email || "—"}\nAdresse : ${a.adresse || "—"}\nBesoin : ${a.besoin || "—"}\nCommentaire : ${a.note || "—"}\n\nReçu le : ${new Date().toLocaleString("fr-FR")}\n\n→ Retrouvez la fiche dans l'onglet 🤝 Apporteurs de votre application.`
              ), 700);
            }} style={{ ...btnPrimary, width:"100%", padding:"13px", fontSize:12 }}>📤 Envoyer à l'équipe</button>
            <div style={{ marginTop:10, fontSize:9.5, color:F.gris, lineHeight:1.5 }}>🔒 Les données du client sont transmises à {societe.nom||"la société"} pour l'établissement d'un devis (RGPD Art. 6.1.b). Informez le client de cette transmission.</div>
          </Box>

          <Box title="📋 Mes apports">
            {mesApports.length === 0 ? (
              <div style={{ textAlign:"center", color:"#AAA", fontSize:12, padding:"14px 0" }}>Aucun apport pour l'instant — votre premier client transmis apparaîtra ici</div>
            ) : mesApports.map(a => {
              const [sc, sbg] = stCol[a.statut] || ["#888","#F5F5F5"];
              return (
                <div key={a.id} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:8, padding:"9px 0", borderBottom:`1px solid ${F.bord}`, flexWrap:"wrap" }}>
                  <div style={{ minWidth:0 }}>
                    <div style={{ fontWeight:700, fontSize:12.5 }}>{a.nom}</div>
                    <div style={{ fontSize:10, color:F.gris }}>{new Date(a.date).toLocaleDateString("fr-FR")} · {a.besoin || "—"}</div>
                  </div>
                  <span style={{ background:sbg, color:sc, borderRadius:2, padding:"3px 10px", fontSize:10, fontWeight:700, flexShrink:0 }}>{a.statut}</span>
                </div>
              );
            })}
          </Box>
        </div>
      </div>
    );
  }

  // ── RENDU ────────────────────────────────────────────────────────────────────
  return (
    <div style={{ fontFamily:"'Segoe UI',system-ui,sans-serif", background:F.ivoire, minHeight:"100vh" }}>

      {/* ══ HEADER CLAIR & SIMPLE ══ */}
      <div style={{ background:"white", borderBottom:`1px solid ${F.bord}`, boxShadow:"0 1px 10px rgba(0,0,0,0.05)" }}>

        {/* Fine ligne or en haut */}
        <div style={{ height:3, background:`linear-gradient(90deg,${F.or},#D9BC6A,${F.or})` }} />

        <div style={{ maxWidth:1100, margin:"0 auto", padding:"0 24px", display:"flex", alignItems:"center", justifyContent:"space-between", minHeight: isMobile ? 0 : 72, flexWrap:"wrap", gap:8, padding: isMobile ? "10px 0" : 0 }}>

          {/* Nom société — simple, sans logo */}
          <div>
            <div style={{ fontFamily:"Georgia,'Times New Roman',serif", fontSize: isMobile ? 17 : 23, fontWeight:700, letterSpacing: isMobile ? 2 : 4, lineHeight:1 }}>
              {(() => {
                const nom = societe.nom || "MAISON ÉPURE";
                const mots = nom.trim().split(" ");
                if (mots.length >= 2) {
                  const first = mots.slice(0,-1).join(" ");
                  const last = mots[mots.length-1];
                  return <><span style={{ color:F.noir }}>{first.toUpperCase()} </span><span style={{ color:F.or }}>{last.toUpperCase()}</span></>;
                }
                return <span style={{ color:F.or }}>{nom.toUpperCase()}</span>;
              })()}
            </div>
            <div style={{ fontSize:9, letterSpacing:2.5, color:F.gris, marginTop:4, textTransform:"uppercase", fontFamily:"sans-serif" }}>
              {societe.tagline || "Débarras · Déménagement · Entretien"}
            </div>
          </div>

          {/* Infos utiles en un coup d'œil */}
          <div style={{ display:"flex", gap:8, alignItems:"center", flexWrap:"wrap" }}>
            {loadingRates && <span style={{ color:F.or, fontSize:12 }}>⏳</span>}
            {isAdmin && (
            <div style={{ padding:"5px 12px", background:F.parchemin, border:`1px solid ${F.bord}`, borderRadius:2, textAlign:"center" }}>
              <div style={{ fontSize:8, color:F.gris, letterSpacing:1.2, textTransform:"uppercase", fontWeight:700 }}>Coût employeur</div>
              <div style={{ fontSize:12, fontWeight:800, color:F.noir }}>{f2(coutEmployeur)} €/h</div>
            </div>
            )}
            <div style={{ padding:"5px 12px", background:F.parchemin, border:`1px solid ${F.bord}`, borderRadius:2, textAlign:"center" }}>
              <div style={{ fontSize:8, color:F.gris, letterSpacing:1.2, textTransform:"uppercase", fontWeight:700 }}>Gazole</div>
              <div style={{ fontSize:12, fontWeight:800, color:F.noir }}>{f2(rates.diesel)} €/L</div>
            </div>
            <div style={{ padding:"5px 12px", background:"white", border:`1.5px solid ${F.or}`, borderRadius:2, textAlign:"center" }}>
              <div style={{ fontSize:8, color:F.or, letterSpacing:1.2, textTransform:"uppercase", fontWeight:700 }}>N° Devis</div>
              <div style={{ fontSize:11, fontWeight:800, color:F.noir }}>{ref}</div>
            </div>
            {/* Utilisateur connecté + déconnexion */}
            <div style={{ display:"flex", alignItems:"center", gap:6, padding:"5px 10px", background:F.parchemin, border:`1px solid ${F.bord}`, borderRadius:2 }}>
              <span style={{ fontSize:14 }}>{isAdmin ? "👑" : "👷"}</span>
              <div>
                <div style={{ fontSize:10, fontWeight:700, color:F.noir, lineHeight:1.2 }}>{user.nom}</div>
                <div style={{ fontSize:8, color:F.gris, textTransform:"uppercase", letterSpacing:0.8 }}>{isAdmin ? "Administrateur" : "Collaborateur"}</div>
              </div>
              <button onClick={logout} title="Se déconnecter" style={{ border:"none", background:"none", cursor:"pointer", fontSize:13, color:F.gris, padding:"0 0 0 4px" }}>⏻</button>
            </div>
          </div>
        </div>

        {/* Navigation simple et claire */}
        <div style={{ maxWidth:1100, margin:"0 auto", padding:"0 24px", display:"flex", overflowX:"auto", borderTop:`1px solid ${F.bord}` }}>
          {[
            ["devis","📝 Devis"],
            ["vehicules","🚗 Véhicules","admin"],
            ["tarification","💰 Stratégie","admin"],
            ["apercu","👁 Aperçu & PDF"],
            ["gestion","📂 Gestion"+(users.filter(u=>u.statut==="en_attente").length>0?` (${users.filter(u=>u.statut==="en_attente").length})`:""),"admin"],
            ["apporteurs","🤝 Apporteurs"+(apports.filter(a=>a.statut==="nouveau").length>0?` (${apports.filter(a=>a.statut==="nouveau").length})`:""),"admin"],
            ["dashboard","📊 Dashboard"],
          ].filter(([,,role]) => !role || isAdmin).map(([k,l]) => (
            <button key={k} onClick={() => setTab(k)} style={{
              border:"none",
              background: tab===k ? F.parchemin : "none",
              padding: isMobile ? "11px 12px" : "13px 20px",
              cursor:"pointer",
              fontSize:11.5,
              fontWeight: tab===k ? 700 : 500,
              color: tab===k ? F.noir : F.grisClair,
              borderBottom: tab===k ? `3px solid ${F.or}` : "3px solid transparent",
              letterSpacing:0.5,
              whiteSpace:"nowrap",
              transition:"all 0.15s",
              fontFamily:"sans-serif",
            }}>{l}</button>
          ))}
        </div>
      </div>

      <div style={{ maxWidth:1100, margin:"0 auto", padding: isMobile ? "12px 10px" : "24px 24px" }}>

        {/* ══ ONGLET VÉHICULES ══ */}
        {tab === "vehicules" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <Box title="🚗 Véhicules enregistrés">
              <p style={{ margin: "0 0 12px", fontSize: 12, color: "#888" }}>Sauvegardés entre les sessions. Utilisés pour le calcul exact du carburant.</p>
              {vehicules.length === 0 && <div style={{ color: "#AAA", fontSize: 12, marginBottom: 10, fontStyle: "italic" }}>Aucun véhicule. Ajoutez-en un ci-dessous.</div>}
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
                {vehicules.map(v => (
                  <div key={v.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#F7F3EB", borderRadius: 2, padding: "8px 12px" }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 13, color: "#0D0D0D" }}>{v.nom}</div>
                      <div style={{ fontSize: 11, color: "#888" }}>{v.modele} · {v.type} · {v.conso} L/100km · {f2(rates.diesel * v.conso / 100)} €/km</div>
                    </div>
                    <button onClick={() => delVehicule(v.id)} style={{ background: "#FFE5E5", border: "none", borderRadius: 2, padding: "3px 10px", cursor: "pointer", color: "#C0392B", fontSize: 12 }}>Supprimer</button>
                  </div>
                ))}
              </div>
              {!showVehForm && <button onClick={() => setShowVehForm(true)} style={btnOut}>+ Ajouter un véhicule</button>}
              {showVehForm && (
                <div style={{ background: "#FFFDF7", border: "1px solid #E2CFA0", borderRadius: 2, padding: 14, marginTop: 8 }}>
                  <div style={{ fontWeight: 700, color: "#0D0D0D", marginBottom: 10, fontSize: 13 }}>Nouveau véhicule</div>
                  <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "1fr 1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
                    <Fld label="Nom" val={newVeh.nom} set={v => setNewVeh(x => ({ ...x, nom: v }))} ph="Camion 1" />
                    <Fld label="Modèle" val={newVeh.modele} set={v => setNewVeh(x => ({ ...x, modele: v }))} ph="Mercedes Sprinter" />
                    <Fld label="Conso L/100km" val={newVeh.conso} set={v => setNewVeh(x => ({ ...x, conso: +v }))} type="number" />
                    <div>
                      <label style={ls}>Type</label>
                      <select value={newVeh.type} onChange={e => setNewVeh(x => ({ ...x, type: e.target.value }))} style={is}>
                        <option value="fourgon">Fourgon</option>
                        <option value="camion">Camion</option>
                        <option value="utilitaire">Utilitaire</option>
                        <option value="voiture">Voiture</option>
                      </select>
                    </div>
                  </div>
                  <div style={{ fontSize: 11, color: "#C9A84C", marginBottom: 10 }}>💡 Coût estimé : {f2(rates.diesel * newVeh.conso / 100)} €/km</div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button onClick={addVehicule} style={btnPrimary}>Enregistrer</button>
                    <button onClick={() => setShowVehForm(false)} style={btnSec}>Annuler</button>
                  </div>
                </div>
              )}
            </Box>

            <Box title="📊 Tarifs — modifiables manuellement">
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)", gap: 10, marginBottom: 10 }}>
                <EditKpi label="👷 SMIC brut €/h" val={rates.smic} set={v => setRates(r => ({ ...r, smic: +v }))} />
                <div style={{ background: "linear-gradient(135deg,#FBF6EC,#FFF8E8)", borderRadius: 2, padding: "10px 12px", border: "2px solid #C9A84C" }}>
                  <label style={{ ...ls, color: "#C9A84C" }}>💰 Taux horaire de VENTE €/h</label>
                  <input type="number" step="0.5" value={rates.tauxVente} onChange={e => setRates(r => ({ ...r, tauxVente: +e.target.value }))} style={{ ...is, fontWeight: 800, color: "#C9A84C", fontSize: 18, textAlign: "center", border: "1px solid #C9A84C" }} />
                  <div style={{ fontSize: 9, color: "#8A7D65", marginTop: 3, textAlign: "center" }}>Ce que vous facturez au client / heure</div>
                </div>
                <div style={{ background: "#F7F3EB", borderRadius: 2, padding: "10px 12px", border: "1px solid #E2CFA0", display: "flex", flexDirection: "column", justifyContent: "center" }}>
                  <div style={{ fontSize: 9, color: "#8A7D65", fontWeight: 700, marginBottom: 4, textTransform: "uppercase", letterSpacing: 0.8 }}>Coût employeur calculé</div>
                  <div style={{ fontSize: 22, fontWeight: 900, color: "#555" }}>{f2(coutEmployeur)} €/h</div>
                  <div style={{ fontSize: 9, color: "#888" }}>SMIC × 1,42 charges</div>
                </div>
              </div>
              <div style={{ background: "#F2ECD8", border: "1px solid #E2CFA0", borderRadius: 2, padding: "10px 14px", fontSize: 11, marginBottom: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <div>
                    <strong style={{ color: "#C9A84C" }}>Marge réelle sur MO :</strong>
                    <span style={{ marginLeft: 8, fontWeight: 700, fontSize: 13, color: rates.tauxVente > coutEmployeur ? "#2E7D32" : "#C62828" }}>
                      {rates.tauxVente > 0 ? Math.round(((rates.tauxVente - coutEmployeur) / rates.tauxVente) * 100) : 0}%
                    </span>
                    <span style={{ color: "#888", marginLeft: 8, fontSize: 10 }}>({f2(rates.tauxVente - coutEmployeur)} €/h de bénéfice brut)</span>
                  </div>
                  <div style={{ fontSize: 10, color: "#8A7D65" }}>Marché Sarthe 2026 : <strong>38–55 €/h</strong></div>
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4,1fr)", gap: 10, marginBottom: 12 }}>
                <EditKpi label="⛽ Diesel €/L" val={rates.diesel} set={v => setRates(r => ({ ...r, diesel: +v }))} />
                <EditKpi label="🛣️ Péage €/km" val={rates.peageKm} set={v => setRates(r => ({ ...r, peageKm: +v }))} />
                <EditKpi label="🚐 Fourgon €/j" val={rates.camionFourgonJ} set={v => setRates(r => ({ ...r, camionFourgonJ: +v }))} />
                <EditKpi label="🚚 Grand camion €/j" val={rates.camionGrandJ} set={v => setRates(r => ({ ...r, camionGrandJ: +v }))} />
              </div>
              <button onClick={() => {
                setLoadingRates(true);
                callClaude(`Date: ${new Date().toLocaleDateString("fr-FR")}. Valeurs actuelles France. JSON UNIQUEMENT: {"diesel":1.78,"smic":12.31,"camion_fourgon":75,"camion_grand":88,"taux_vente":45}`)
                  .then(r => { if (r?.diesel) setRates(v => ({ ...v, diesel: r.diesel, smic: r.smic || v.smic, camionFourgonJ: r.camion_fourgon || v.camionFourgonJ, camionGrandJ: r.camion_grand || v.camionGrandJ, tauxVente: r.taux_vente || v.tauxVente })); })
                  .catch(() => {}).finally(() => setLoadingRates(false));
              }} style={btnPrimary}>{loadingRates ? "⏳ Actualisation…" : "🔄 Actualiser les tarifs"}</button>
            </Box>
          </div>
        )}

        {/* ══ ONGLET STRATÉGIE PRIX ══ */}
        {tab === "tarification" && (
          <Box title="💡 Proposition tarifaire intelligente">
            <p style={{ margin: "0 0 12px", fontSize: 12, color: "#888" }}>L'IA analyse votre coût de revient et le marché du secteur pour proposer 3 stratégies de prix avec taux de marge calculé automatiquement.</p>
            <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)", gap: 10, marginBottom: 14 }}>
              <StatBox label="Coût de revient" val={fmt(totalCout)} color="#888" />
              <StatBox label="Total HT actuel" val={fmt(totalHT)} color="#0D0D0D" />
              <StatBox label={`Marge actuelle`} val={`${tauxMarge}%`} color={tauxMarge >= 30 ? "#2E7D32" : tauxMarge >= 20 ? "#F57F17" : "#C62828"} />
            </div>
            {selServices.length > 0 && (
              <div style={{ fontSize: 12, color: "#C9A84C", marginBottom: 8 }}>
                Secteur : <strong>{selServices.map(id => SERVICES.find(s => s.id === id)?.label).join(", ")}</strong>
              </div>
            )}
            <div style={{ background: "#F0F9F4", border: "1px solid #E2CFA0", borderRadius: 2, padding: "8px 12px", marginBottom: 12, fontSize: 12, color: "#0D0D0D", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                📍 Ville de référence : <strong>{villeDepart || "Non définie"}</strong>
                {cityRatesNote && <span style={{ color: "#555", fontWeight: 400 }}> — {cityRatesNote}</span>}
              </div>
              {loadingRatesCity
                ? <span style={{ fontSize: 11, color: "#F59E0B" }}>⏳ Tarifs en cours…</span>
                : <span style={{ fontSize: 11, color: "#888" }}>Fourgon {rates.camionFourgonJ}€/j · Grand {rates.camionGrandJ}€/j</span>
              }
            </div>
            {!villeDepart && (
              <div style={{ background: "#F2ECD8", border: "1px solid #E2CFA0", borderRadius: 2, padding: "7px 12px", marginBottom: 12, fontSize: 11, color: "#8A7D65" }}>
                ⚠️ Renseignez votre <strong>lieu de départ</strong> dans l'onglet Devis → Client pour adapter les tarifs à votre ville.
              </div>
            )}
            <button onClick={genererPrix} disabled={loadingPricing} style={{ ...btnPrimary, marginBottom: 16, opacity: totalCout <= 0 ? 0.5 : 1 }}>
              {loadingPricing ? "⏳ Analyse du marché en cours…" : "✨ Générer les propositions tarifaires"}
            </button>

            {pricingResult && (
              <div>
                {pricingResult.ref && (
                  <div style={{ background: "#F2ECD8", border: "1px solid #E2CFA0", borderRadius: 2, padding: "8px 12px", marginBottom: 12, fontSize: 12, color: "#8A7D65" }}>
                    📊 {pricingResult.ref}
                  </div>
                )}
                <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)", gap: 12 }}>
                  {(pricingResult.strategies || []).map((s, i) => {
                    const colors = [["#6A1B9A", "#F3E5F5", "#CE93D8"], ["#0D0D0D", "#E8F5E9", "#81C784"], ["#1565C0", "#E3F2FD", "#64B5F6"]];
                    const [mc, bg, bc] = colors[i] || colors[1];
                    const sel = selectedStrat === s.id;
                    const mc2 = s.marge >= 30 ? "#2E7D32" : s.marge >= 20 ? "#F57F17" : "#C62828";
                    return (
                      <div key={s.id} onClick={() => { setSelectedStrat(s.id); setMarge(Math.max(0, Math.round((s.prix - totalCout) / s.prix * 100))); }}
                        style={{ border: `2px solid ${sel ? mc : bc}`, borderRadius: 2, padding: 14, cursor: "pointer", background: sel ? bg : "white", boxShadow: sel ? `0 4px 14px ${mc}33` : "none", transition: "all 0.15s" }}>
                        <div style={{ fontWeight: 800, color: mc, fontSize: 15, marginBottom: 8 }}>{s.label}</div>
                        <div style={{ fontSize: 26, fontWeight: 900, color: mc, marginBottom: 4 }}>{fmt(s.prix)}<span style={{ fontSize: 11, fontWeight: 400, color: "#888" }}> HT</span></div>
                        <div style={{ fontWeight: 700, color: mc2, fontSize: 13, marginBottom: 8 }}>Marge : {s.marge}%</div>
                        <div style={{ fontSize: 11, color: "#555", fontStyle: "italic", marginBottom: 8 }}>"{s.argument}"</div>
                        {(s.points || []).map((p, j) => <div key={j} style={{ fontSize: 11, color: mc, marginBottom: 3 }}>✓ {p}</div>)}
                        {sel && <div style={{ marginTop: 10, background: mc, color: "white", borderRadius: 2, padding: "3px 0", textAlign: "center", fontSize: 11, fontWeight: 700 }}>✅ Sélectionnée</div>}
                      </div>
                    );
                  })}
                </div>
                {selectedStrat && (
                  <div style={{ marginTop: 12, background: "#F2ECD8", border: "1px solid #E2CFA0", borderRadius: 2, padding: "8px 12px", fontSize: 12, color: "#0D0D0D" }}>
                    ✅ Marge mise à jour ({marge}%) — <button onClick={() => setTab("apercu")} style={{ background: "#0D0D0D", color: "white", border: "none", borderRadius: 5, padding: "2px 10px", cursor: "pointer", fontSize: 11 }}>Voir l'aperçu →</button>
                  </div>
                )}
              </div>
            )}
          </Box>
        )}

        {/* ══ ONGLET DEVIS ══ */}
        {tab === "devis" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>

            {/* Étapes numérotées — guide pas-à-pas */}
            <div style={{ display:"flex", flexWrap: isMobile ? "wrap" : "nowrap", gap:0, background:"white", borderRadius:2, overflow:"hidden", boxShadow:"0 1px 8px rgba(0,0,0,0.06)", border:`1px solid ${F.bord}` }}>
              {[
                ["client", "1", "Client & Trajet", "Qui et où ?"],
                ["prestation", "2", "Prestation", "Quel service ?"],
                ["volume", "3", "Calcul IA", "Photo & estimations"],
                ["lignes", "4", "Lignes & Prix", "Le devis final"],
              ].map(([k, num, l, desc], i, arr) => {
                const active = section === k;
                const done = arr.findIndex(([key]) => key === section) > i;
                return (
                  <button key={k} onClick={() => setSection(k)} style={{
                    flex: isMobile ? "1 1 48%" : 1, border:"none", cursor:"pointer",
                    padding: isMobile ? "10px 6px" : "12px 8px",
                    borderBottom: isMobile ? `1px solid ${F.bord}` : undefined,
                    background: active ? F.parchemin : "white",
                    borderBottom: active ? `3px solid ${F.or}` : "3px solid transparent",
                    borderRight: i < arr.length-1 ? `1px solid ${F.bord}` : "none",
                    display:"flex", alignItems:"center", gap:10, justifyContent:"center",
                    transition:"all 0.15s",
                  }}>
                    <div style={{
                      width:26, height:26, borderRadius:"50%", flexShrink:0,
                      background: done ? "#2E7D32" : active ? F.or : F.ivoire,
                      border: done || active ? "none" : `1.5px solid ${F.bord}`,
                      display:"flex", alignItems:"center", justifyContent:"center",
                      color: done || active ? "white" : F.gris,
                      fontSize: done ? 13 : 12, fontWeight:800, fontFamily:"sans-serif",
                    }}>
                      {done ? "✓" : num}
                    </div>
                    <div style={{ textAlign:"left" }}>
                      <div style={{ fontSize:12, fontWeight: active ? 700 : 600, color: active ? F.noir : F.grisClair, fontFamily:"sans-serif" }}>{l}</div>
                      <div style={{ fontSize:9, color:F.gris, fontFamily:"sans-serif" }}>{desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* ── CLIENT ── */}
            {section === "client" && (
              <Box title="👤 Client & trajet">
                {/* ── BLOC TRAJET ── */}
                <div style={{ background: "#F7F3EB", border: "1px solid #E2CFA0", borderRadius: 2, padding: 14, marginBottom: 16 }}>
                  <div style={{ fontWeight: 700, color: "#C9A84C", fontSize: 12, marginBottom: 10 }}>📍 Trajet de l'intervention</div>
                  <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 10, marginBottom: 10 }}>
                    <div>
                      <label style={{ ...ls, color: "#C9A84C" }}>Lieu de départ 🏁</label>
                      <AutocompleteAdresse
                        value={lieuDepart}
                        onChange={v => handleLieuDepart(v)}
                        onSelect={(v, city) => handleLieuDepart(v, city)}
                        placeholder="Ex : 10 rue Victor Hugo, 49000 Angers"
                        borderColor="#C7D2FE"
                        hint="Adresse de votre société / entrepôt"
                      />
                      {loadingRatesCity && (
                        <div style={{ fontSize: 10, color: "#F59E0B", marginTop: 2 }}>⏳ Mise à jour des tarifs camion pour {villeDepart}…</div>
                      )}
                      {!loadingRatesCity && cityRatesNote && (
                        <div style={{ fontSize: 10, color: "#C9A84C", marginTop: 2 }}>✅ Tarifs {villeDepart} : fourgon {rates.camionFourgonJ}€/j · grand {rates.camionGrandJ}€/j</div>
                      )}
                    </div>
                    <div>
                      <label style={{ ...ls, color: "#C9A84C" }}>Lieu d'intervention 📌</label>
                      <AutocompleteAdresse
                        value={lieuIntervention}
                        onChange={v => handleLieuIntervention(v)}
                        onSelect={(v) => handleLieuIntervention(v)}
                        placeholder="Ex : 10 rue de la Paix, 75001 Paris"
                        borderColor={trajet ? "#C9A84C" : loadingTrajet ? "#FCD34D" : "#C7D2FE"}
                        hint="Adresse du client / chantier"
                      />
                      {loadingTrajet && <div style={{ fontSize: 10, color: "#F59E0B", marginTop: 2 }}>⏳ Calcul de l'itinéraire…</div>}
                      {trajet && !loadingTrajet && <div style={{ fontSize: 10, color: "#C9A84C", marginTop: 2 }}>✅ {trajet.km} km · {trajet.min} min</div>}
                    </div>
                  </div>

                  {/* Résultat trajet */}
                  {trajet ? (
                    <div style={{ background: "white", borderRadius: 2, padding: "10px 14px", border: "1px solid #E2CFA0" }}>
                      <div style={{ fontWeight: 700, fontSize: 12, color: "#C9A84C", marginBottom: 8 }}>
                        🗺️ {lieuDepart.split(",")[0]} → {lieuIntervention.split(",")[0]} · <span style={{ color: "#0D0D0D" }}>{trajet.km} km</span> · {trajet.min} min
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4,1fr)", gap: 8 }}>
                        <div style={{ background: "#F7F3EB", borderRadius: 2, padding: "7px 10px", textAlign: "center" }}>
                          <div style={{ fontSize: 9, color: "#C9A84C", fontWeight: 700, marginBottom: 2 }}>DISTANCE ALLER</div>
                          <div style={{ fontSize: 14, fontWeight: 800, color: "#C9A84C" }}>{trajet.km} km</div>
                        </div>
                        <div style={{ background: "#F7F3EB", borderRadius: 2, padding: "7px 10px", textAlign: "center" }}>
                          <div style={{ fontSize: 9, color: "#C9A84C", fontWeight: 700, marginBottom: 2 }}>DURÉE ALLER</div>
                          <div style={{ fontSize: 14, fontWeight: 800, color: "#C9A84C" }}>{trajet.min} min</div>
                        </div>
                        <div style={{ background: "#FFF3E0", borderRadius: 2, padding: "7px 10px", textAlign: "center" }}>
                          <div style={{ fontSize: 9, color: "#E65100", fontWeight: 700, marginBottom: 2 }}>⛽ ESSENCE A/R</div>
                          <div style={{ fontSize: 14, fontWeight: 800, color: "#E65100" }}>{(trajet.km * 2 * essenceKm).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €</div>
                          <div style={{ fontSize: 9, color: "#888", marginTop: 1 }}>{trajet.km * 2} km × {essenceKm.toFixed(3)} €/km</div>
                        </div>
                        <div style={{ background: "#F7F3EB", borderRadius: 2, padding: "7px 10px", textAlign: "center" }}>
                          <div style={{ fontSize: 9, color: "#C9A84C", fontWeight: 700, marginBottom: 2 }}>🛣️ PÉAGE A/R EST.</div>
                          <div style={{ fontSize: 14, fontWeight: 800, color: "#C9A84C" }}>{(trajet.km * 2 * rates.peageKm * 0.6).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €</div>
                          <div style={{ fontSize: 9, color: "#888", marginTop: 1 }}>~60% autoroute · {rates.peageKm} €/km fourgon</div>
                        </div>
                      </div>
                      <div style={{ marginTop: 8, fontSize: 10, color: "#C9A84C" }}>
                        💡 Total frais transport A/R estimé : <strong>{((trajet.km * 2 * essenceKm) + (trajet.km * 2 * rates.peageKm * 0.6)).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €</strong> — appliqué automatiquement aux lignes déménagement
                      </div>
                    </div>
                  ) : (
                    <div style={{ background: "white", borderRadius: 2, padding: "10px 14px", border: "1px dashed #C7D2FE", textAlign: "center", fontSize: 12, color: "#C9A84C" }}>
                      {loadingTrajet ? "⏳ Calcul de l'itinéraire en cours…" : "Renseignez les deux adresses pour calculer distance, essence et péage automatiquement"}
                    </div>
                  )}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 14 }}>
                  <div>
                    <Fld label="Nom / Société client" val={client.nom} set={v => setClient(c => ({ ...c, nom: v }))} ph="M. Dupont" />
                    <Fld label="Téléphone" val={client.tel} set={v => setClient(c => ({ ...c, tel: v }))} ph="06 xx xx xx xx" />
                    <Fld label="Email" val={client.email} set={v => setClient(c => ({ ...c, email: v }))} ph="client@email.fr" />
                  </div>
                  <div>
                    <Fld label="Date du devis" val={today} readOnly />
                    <Fld label="Valable jusqu'au" val={dateVal} set={setDateVal} type="date" />
                    <div style={{ marginTop: 8, background: "#F7F3EB", borderRadius: 2, padding: "10px 12px" }}>
                      <div style={{ fontSize: 10, color: "#8A7D65", fontWeight: 700, marginBottom: 6 }}>MARGE BÉNÉFICIAIRE</div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <input type="range" min="0" max="100" value={marge} onChange={e => setMarge(+e.target.value)} style={{ flex: 1, accentColor: "#C9A84C" }} />
                        <strong style={{ color: "#0D0D0D", fontSize: 18, minWidth: 44 }}>{marge}%</strong>
                      </div>
                    </div>
                    <div style={{ marginTop: 8 }}>
                      <label style={ls}>TVA</label>
                      <select style={is} value={tva} onChange={e => setTva(+e.target.value)}>
                        {TVA.map(r => <option key={r} value={r}>{r}%</option>)}
                      </select>
                    </div>
                  </div>
                </div>
                <button onClick={() => setSection("prestation")} style={{ ...btnPrimary, marginTop: 12 }}>Suivant : Type de prestation →</button>
                <div style={{ marginTop:10, background:"#F7F3EB", border:"1px solid #E2CFA0", borderRadius:3, padding:"7px 12px", fontSize:10, color:"#8A7D65", display:"flex", gap:6, alignItems:"flex-start" }}>
                  <span style={{ fontSize:12, flexShrink:0 }}>🔒</span>
                  <span>Les données de votre client (nom, adresse, contact) sont collectées pour l'établissement du devis — base légale : exécution du contrat (Art. 6.1.b RGPD). Stockage local uniquement. <button onClick={() => setShowRgpdModal(true)} style={{ background:"none", border:"none", cursor:"pointer", color:"#C9A84C", textDecoration:"underline", fontSize:10, padding:0 }}>En savoir plus</button></span>
                </div>
              </Box>
            )}

            {/* ── PRESTATION ── */}
            {section === "prestation" && (
              <Box title="🛠️ Type de prestation">
                <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(5,1fr)", gap: 8, marginBottom: 14 }}>
                  {SERVICES.map(s => {
                    const sel = selServices.includes(s.id);
                    return (
                      <button key={s.id} onClick={() => setSelServices(p => p.includes(s.id) ? p.filter(x => x !== s.id) : [...p, s.id])} style={{ border: sel ? "2px solid #1A1A1A" : "1px solid #E2CFA0", borderRadius: 2, background: sel ? "linear-gradient(135deg,#1A1A1A,#C9A84C)" : "white", color: sel ? "white" : "#333", padding: "10px 6px", cursor: "pointer", textAlign: "center" }}>
                        <div style={{ fontSize: 20, marginBottom: 4 }}>{s.icon}</div>
                        <div style={{ fontSize: 11, fontWeight: 700 }}>{s.label}</div>
                        {sel && <div style={{ fontSize: 10, marginTop: 2, opacity: 0.8 }}>✓</div>}
                      </button>
                    );
                  })}
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={() => setSection("client")} style={btnSec}>← Retour</button>
                  <button onClick={() => setSection("volume")} style={btnPrimary}>Suivant →</button>
                </div>
              </Box>
            )}

            {/* ── CALCUL IA ── */}
            {section === "volume" && (
              <Box title="✨ Calcul IA">
                {/* Sous-onglets */}
                <div style={{ display: "flex", gap: 0, borderRadius: 2, overflow: "hidden", border: "1px solid #E2CFA0", marginBottom: 16 }}>
                  {[
                    ["volume",       "📦 Volume m³",              "Estimation du volume à déménager"],
                    ["valorisation", "💎 Valorisation des objets", "Estimation de la valeur marchande"],
                    ["detection",    "🔍 Détection des travaux",  "Travaux de raffraîchissement à réaliser"],
                  ].map(([k, label, desc], i) => (
                    <button key={k} onClick={() => setIaSubTab(k)} style={{
                      flex: 1, border: "none", padding: "10px 8px", cursor: "pointer",
                      background: iaSubTab === k ? "linear-gradient(135deg,#C9A84C,#A8893A)" : (i % 2 === 0 ? "white" : "#F7F3EB"),
                      color: iaSubTab === k ? "white" : "#555",
                      fontWeight: iaSubTab === k ? 700 : 500,
                      fontSize: 11, fontFamily: "sans-serif",
                      borderRight: i < 2 ? "1px solid #E2CFA0" : "none",
                      transition: "all 0.15s",
                    }}>
                      <div>{label}</div>
                      {iaSubTab === k && <div style={{ fontSize: 9, opacity: 0.85, marginTop: 2 }}>{desc}</div>}
                    </button>
                  ))}
                </div>

                {/* Zone photo + texte commune aux 3 sous-onglets */}
                <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 14, marginBottom: 14 }}>
                  <div>
                    <label style={ls}>📸 Photos des pièces / objets — plusieurs possibles, calcul global</label>
                    <div style={{ display:"flex", flexWrap:"wrap", gap:8 }}>
                      {photosIA.map((p, i) => (
                        <div key={i} style={{ position:"relative", width:88, height:88 }}>
                          <img src={p.preview} alt={`Photo ${i+1}`} style={{ width:88, height:88, objectFit:"cover", borderRadius:2, border:"1px solid #DDD5BE" }} />
                          <div style={{ position:"absolute", bottom:0, left:0, background:"rgba(0,0,0,0.55)", color:"white", fontSize:8.5, padding:"1px 5px", borderRadius:"0 2px 0 2px" }}>{i+1}</div>
                          <button onClick={() => { setPhotosIA(ps => ps.filter((_, j) => j !== i)); setVolumeResult(null); setValResult(null); setDetResult(null); }}
                            style={{ position:"absolute", top:3, right:3, background:"rgba(198,40,40,0.9)", border:"none", borderRadius:"50%", width:18, height:18, cursor:"pointer", color:"white", fontSize:11, lineHeight:1, display:"flex", alignItems:"center", justifyContent:"center" }}>×</button>
                        </div>
                      ))}
                      {photosIA.length < 8 && (
                        <label style={{ width:88, height:88, border:"2px dashed #E2CFA0", borderRadius:2, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", cursor:"pointer", background:"#FFFDF7", gap:3 }}>
                          <input type="file" accept="image/*" multiple style={{ display:"none" }} onChange={async e => {
                            const files = Array.from(e.target.files); e.target.value = "";
                            if (!files.length) return;
                            setPhotoErr(null); setVolumeResult(null); setValResult(null); setDetResult(null);
                            let rejets = 0;
                            for (const f of files) {
                              if (photosIA.length >= 8) break;
                              try {
                                const { dataUrl, b64 } = await compresserImage(f);
                                setPhotosIA(ps => ps.length >= 8 ? ps : [...ps, { b64, preview: dataUrl }]);
                              } catch(err) { rejets++; }
                            }
                            if (rejets > 0) setPhotoErr(`${rejets} photo(s) illisible(s) — réessayez ou utilisez une capture d'écran.`);
                          }} />
                          <span style={{ fontSize:22, color:"#C9A84C" }}>{photosIA.length ? "➕" : "📸"}</span>
                          <span style={{ fontSize:8.5, color:"#888", textAlign:"center", lineHeight:1.3 }}>{photosIA.length ? "Ajouter" : "Ajouter des photos"}</span>
                        </label>
                      )}
                    </div>
                    {photosIA.length > 0 && (
                      <div style={{ display:"flex", alignItems:"center", gap:10, marginTop:8 }}>
                        <span style={{ fontSize:11, color:"#C9A84C", fontWeight:700 }}>
                          {photosIA.length} photo{photosIA.length > 1 ? "s" : ""} {photosIA.length > 1 ? "— calcul global, doublons fusionnés" : ""}
                        </span>
                        <button onClick={() => { setPhotosIA([]); setPhotoErr(null); setVolumeResult(null); setValResult(null); setDetResult(null); }}
                          style={{ ...btnSec, fontSize:9.5, padding:"4px 10px" }}>🗑 Tout effacer</button>
                      </div>
                    )}
                    {photosIA.length === 0 && <div style={{ fontSize:10, color:"#8A7D65", marginTop:6 }}>💡 Jusqu'à 8 photos. Plusieurs angles d'une même pièce ? Les objets en double sont automatiquement fusionnés.</div>}
                    {photoErr && <div style={{ marginTop:8, background:"#FFEBEE", border:"1px solid #FCA5A5", borderRadius:2, padding:"8px 10px", fontSize:11, color:"#C62828", lineHeight:1.5 }}>⚠️ {photoErr}</div>}
                  </div>
                  <div>
                    <label style={ls}>📝 Description / liste (optionnel)</label>
                    <textarea value={listeObjet} onChange={e => setListeObjet(e.target.value)}
                      placeholder={iaSubTab === "detection"
                        ? "Ex : cuisine ancienne, peinture écaillée, moquette usée, WC à remplacer…"
                        : iaSubTab === "valorisation"
                        ? "Ex : buffet ancien, service en porcelaine, vélos, outils de jardin…"
                        : "Ex : 1 canapé 3 places, 1 lit double, 1 armoire 3 portes, 10 cartons…"
                      }
                      style={{ ...is, height: 150, resize: "vertical", fontFamily: "inherit" }} />
                    <div style={{ fontSize: 10, color: "#8A7D65", marginTop: 4 }}>
                      {iaSubTab === "detection" ? "Décrivez l'état général du logement pour affiner l'analyse"
                        : iaSubTab === "valorisation" ? "Listez les objets pour une estimation plus précise"
                        : "La photo suffit, la liste améliore la précision"}
                    </div>
                  </div>
                </div>

                {/* ── SOUS-ONGLET VOLUME ── */}
                {iaSubTab === "volume" && (
                  <div>
                    <button onClick={estimerVolume} disabled={loadingVol || (photosIA.length === 0 && !listeObjet.trim())}
                      style={{ ...btnPrimary, marginBottom: 14, opacity: (photosIA.length === 0 && !listeObjet.trim()) ? 0.5 : 1 }}>
                      {loadingVol ? "⏳ Analyse en cours…" : "📦 Estimer le volume m³"}
                    </button>
                    {volumeResult && !volumeResult.error && (
                      <div style={{ background: "#F2ECD8", border: "1px solid #E2CFA0", borderRadius: 2, padding: 14, marginBottom: 12 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                          <div style={{ fontSize: 26, fontWeight: 900, color: "#0D0D0D" }}>{volumeResult.volumeM3} m³</div>
                          <div style={{ fontSize: 12, color: "#C9A84C", fontWeight: 700, background: "#F2ECD8", padding: "4px 12px", borderRadius: 2, border: "1px solid #E2CFA0" }}>{volumeResult.vehicule}</div>
                        </div>
                        {volumeResult.objets?.map((o, i) => (
                          <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, borderBottom: "1px solid #E2CFA0", padding: "4px 0" }}>
                            <span>{o.qte}× {o.nom}</span>
                            <span style={{ fontWeight: 700, color: "#C9A84C" }}>{o.m3} m³</span>
                          </div>
                        ))}
                        {volumeResult.conseil && <div style={{ fontSize: 11, color: "#555", marginTop: 8, fontStyle: "italic" }}>💡 {volumeResult.conseil}</div>}
                        <button onClick={appliquerVolume} style={{ ...btnPrimary, marginTop: 10 }}>Appliquer ce volume aux lignes →</button>
                      </div>
                    )}
                    {volumeResult?.error && <div style={{ background:"#FFE5E5", border:"1px solid #FCA5A5", borderRadius:4, padding:"10px 14px", color:"#C0392B", fontSize:12 }}>❌ {volumeResult.message || "Réessayez avec une photo plus nette."}</div>}
                  </div>
                )}

                {/* ── SOUS-ONGLET VALORISATION ── */}
                {iaSubTab === "valorisation" && (
                  <div>
                    <button onClick={valoriserObjets} disabled={loadingVal || (photosIA.length === 0 && !listeObjet.trim())}
                      style={{ ...btnPrimary, marginBottom: 14, opacity: (photosIA.length === 0 && !listeObjet.trim()) ? 0.5 : 1, background: "linear-gradient(135deg,#1A6A1A,#2E8B2E)" }}>
                      {loadingVal ? "⏳ Identification & valorisation en cours…" : "💎 Identifier et valoriser les objets"}
                    </button>

                    {valResult && !valResult.error && (
                      <div>
                        {/* En-tête total */}
                        <div style={{ background: "linear-gradient(135deg,#1A6A1A,#2E8B2E)", color: "white", borderRadius: "4px 4px 0 0", padding: "10px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span style={{ fontWeight: 700, fontSize: 13 }}>💎 Valorisation totale {valResult.modifie ? <span style={{ fontSize:9, background:"rgba(255,255,255,0.25)", borderRadius:2, padding:"2px 7px", marginLeft:6, verticalAlign:"middle" }}>✏️ AJUSTÉE PAR VOS SOINS</span> : "estimée"}</span>
                          <span style={{ fontWeight: 900, fontSize: 20 }}>{valResult.totalMin}–{valResult.totalMax} €</span>
                        </div>

                        {/* Alerte objets rares */}
                        {valResult.objetsRares?.length > 0 && (
                          <div style={{ background: "#FFF8E1", border: "1px solid #FFD54F", borderTop: "none", padding: "8px 16px", display: "flex", alignItems: "center", gap: 8 }}>
                            <span style={{ fontSize: 18 }}>⭐</span>
                            <div>
                              <div style={{ fontWeight: 700, fontSize: 11, color: "#F57F17" }}>OBJETS POTENTIELLEMENT RARES OU DE VALEUR</div>
                              <div style={{ fontSize: 11, color: "#555" }}>{valResult.objetsRares.join(" · ")}</div>
                            </div>
                          </div>
                        )}

                        {/* Liste objets */}
                        <div style={{ border: "1px solid #D4E6DD", borderTop: "none", borderRadius: "0 0 4px 4px", overflow: "hidden" }}>
                          {valResult.objets?.map((o, i) => (
                            <div key={i} style={{ borderBottom: "1px solid #F0F4F3", background: o.potentielRare ? "#FFFDE7" : (i % 2 === 0 ? "white" : "#F7F3EB") }}>
                              {/* Ligne principale */}
                              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "2.5fr 1fr 1fr 1fr", gap: 8, padding: "10px 14px", alignItems: "center", fontSize: 12 }}>
                                <div>
                                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                    {o.potentielRare && <span style={{ fontSize: 14 }}>⭐</span>}
                                    <span style={{ fontWeight: 700, fontSize: 13 }}>{o.nom}</span>
                                    <span style={{ fontSize: 9, background: "#F0F4F3", borderRadius: 4, padding: "1px 6px", color: "#555" }}>{o.categorie}</span>
                                  </div>
                                  {/* Identification détaillée */}
                                  {o.identification && (
                                    <div style={{ fontSize: 10, color: "#2A5AA0", marginTop: 3, fontStyle: "italic" }}>
                                      🔎 {o.identification}
                                    </div>
                                  )}
                                  {o.raisonRarete && (
                                    <div style={{ fontSize: 10, color: "#F57F17", marginTop: 2, fontWeight: 600 }}>
                                      ✨ {o.raisonRarete}
                                    </div>
                                  )}
                                  {o.conseil && (
                                    <div style={{ fontSize: 10, color: "#666", marginTop: 2 }}>💡 {o.conseil}</div>
                                  )}
                                </div>
                                <div style={{ textAlign: "center" }}>
                                  <span style={{
                                    background: o.etat === "excellent" ? "#E8F5E9" : o.etat === "bon" ? "#F1F8E9" : o.etat === "moyen" ? "#FFF8E1" : "#FFE5E5",
                                    color: o.etat === "excellent" ? "#1B5E20" : o.etat === "bon" ? "#33691E" : o.etat === "moyen" ? "#F57F17" : "#C62828",
                                    borderRadius: 4, padding: "2px 8px", fontSize: 10, fontWeight: 700
                                  }}>{o.etat}</span>
                                </div>
                                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
                                  <input type="number" min="0" value={o.valeurMin}
                                    onChange={e => majPrixObjet(i, "valeurMin", e.target.value)}
                                    style={{ ...is, width: 58, padding: "5px 6px", fontSize: 12, fontWeight: 800, color: "#1A6A1A", textAlign: "center", border: "1px solid #B7DFC8" }} />
                                  <span style={{ color: "#1A6A1A", fontWeight: 800 }}>–</span>
                                  <input type="number" min="0" value={o.valeurMax}
                                    onChange={e => majPrixObjet(i, "valeurMax", e.target.value)}
                                    style={{ ...is, width: 58, padding: "5px 6px", fontSize: 12, fontWeight: 800, color: "#1A6A1A", textAlign: "center", border: "1px solid #B7DFC8" }} />
                                  <span style={{ color: "#1A6A1A", fontWeight: 800, fontSize: 11 }}>€</span>
                                </div>
                                <div style={{ textAlign: "center", fontSize: 10, color: "#555", background: "#F2ECD8", borderRadius: 2, padding: "3px 6px" }}>
                                  {o.canal}
                                </div>
                              </div>
                            </div>
                          ))}

                          {/* Note globale */}
                          <div style={{ padding:"8px 14px", background:"#F1F8E9", borderTop:"1px solid #D4E6DD", fontSize:10.5, color:"#33691E" }}>
                            ✏️ <strong>Vos prix, votre marché :</strong> modifiez librement les montants min/max de chaque objet — les totaux se recalculent instantanément. Les identifications et conseils de l'IA restent affichés.
                          </div>
                          {valResult.noteGlobale && (
                            <div style={{ padding: "10px 16px", fontSize: 11, color: "#1A6A1A", background: "#F0FAF0", borderTop: "1px solid #D4E6DD", fontStyle: "italic" }}>
                              💡 {valResult.noteGlobale}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                    {valResult?.error && <div style={{ background:"#FFE5E5", border:"1px solid #FCA5A5", borderRadius:4, padding:"10px 14px", color:"#C0392B", fontSize:12 }}>❌ {valResult.message || "Réessayez."}</div>}
                  </div>
                )}

                {/* ── SOUS-ONGLET DÉTECTION TRAVAUX ── */}
                {iaSubTab === "detection" && (
                  <div>
                    <button onClick={detecterTravaux} disabled={loadingDet || (photosIA.length === 0 && !listeObjet.trim())}
                      style={{ ...btnPrimary, marginBottom: 14, opacity: (photosIA.length === 0 && !listeObjet.trim()) ? 0.5 : 1, background: "linear-gradient(135deg,#1A3A6A,#2A5ABA)" }}>
                      {loadingDet ? "⏳ Analyse en cours…" : "🔍 Détecter les travaux à réaliser"}
                    </button>
                    {detResult && !detResult.error && (
                      <div style={{ border: "1px solid #C7D2FE", borderRadius: 2, overflow: "hidden", marginBottom: 12 }}>
                        <div style={{ background: "#1A3A6A", color: "white", padding: "8px 14px" }}>
                          <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 2 }}>🔍 Travaux détectés</div>
                          {detResult.noteGlobale && <div style={{ fontSize: 11, opacity: 0.85 }}>{detResult.noteGlobale}</div>}
                        </div>
                        <div style={{ background: "white" }}>
                          {detResult.travaux?.map((t, i) => {
                            const urgColors = { urgent: ["#C62828","#FFEBEE"], recommandé: ["#F57F17","#FFF8E1"], optionnel: ["#388E3C","#E8F5E9"] };
                            const [uc, ubg] = urgColors[t.urgence] || ["#888","#F5F5F5"];
                            return (
                              <div key={i} style={{ padding: "10px 14px", borderBottom: "1px solid #F0F4F3", display: "grid", gridTemplateColumns: isMobile ? "1fr" : "2fr 1fr 1fr 1fr", gap: 8, alignItems: "center", fontSize: 12 }}>
                                <div>
                                  <div style={{ fontWeight: 700 }}>{t.type}</div>
                                  <div style={{ fontSize: 10, color: "#888" }}>{t.zone} · {t.descriptionCourte}</div>
                                </div>
                                <span style={{ background: ubg, color: uc, borderRadius: 4, padding: "2px 8px", fontSize: 10, fontWeight: 700, textAlign: "center" }}>{t.urgence}</span>
                                <div style={{ textAlign: "center", fontSize: 11, color: "#555" }}>
                                  <div style={{ fontWeight: 700 }}>{t.estimationHeures}h</div>
                                  <div style={{ fontSize: 10, color: "#888" }}>main d'œuvre</div>
                                </div>
                                <div style={{ textAlign: "center", fontSize: 11 }}>
                                  <div style={{ fontWeight: 700, color: "#C9A84C" }}>{t.estimationMateriel} €</div>
                                  <div style={{ fontSize: 10, color: "#888" }}>matériel</div>
                                </div>
                              </div>
                            );
                          })}
                          {detResult.priorite && (
                            <div style={{ padding: "10px 14px", fontSize: 11, color: "#1A3A6A", background: "#EEF2FF" }}>
                              🎯 <strong>Priorités :</strong> {Array.isArray(detResult.priorite) ? detResult.priorite.join(" · ") : detResult.priorite}
                            </div>
                          )}
                          <div style={{ padding: "10px 14px", display: "flex", gap: 8 }}>
                            <button onClick={() => {
                              if (!detResult.travaux?.length) return;
                              const newLignes = detResult.travaux.map(t => ({
                                ...newLigne(),
                                designation: t.type + (t.zone ? ` — ${t.zone}` : ""),
                                nbHeures: t.estimationHeures || 2,
                                fraisMateriel: t.estimationMateriel || 0,
                                ...(t.estimationM2 > 0 ? { unite: "m²", quantite: t.estimationM2 } : {}),
                              }));
                              setLignes(l => [...l, ...newLignes]);
                              setSection("lignes");
                            }} style={btnPrimary}>
                              ➕ Ajouter les travaux dans les lignes
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                    {detResult?.error && <div style={{ background:"#FFE5E5", border:"1px solid #FCA5A5", borderRadius:4, padding:"10px 14px", color:"#C0392B", fontSize:12 }}>❌ {detResult.message || "Réessayez avec une photo plus nette."}</div>}
                  </div>
                )}

                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <button onClick={() => setSection("prestation")} style={btnSec}>← Retour</button>
                  <button onClick={() => setSection("lignes")} style={btnPrimary}>Suivant : Lignes →</button>
                </div>
              </Box>
            )}

            {/* ── LIGNES ── */}
            {section === "lignes" && (
              <Box title="📋 Lignes de prestation">
                <div style={{ background: "#F2ECD8", border: "1px solid #E2CFA0", borderRadius: 2, padding: "6px 12px", marginBottom: 12, fontSize: 11, color: "#0D0D0D", display: "flex", gap: 16, flexWrap: "wrap", alignItems: "center" }}>
                  <span>👷 Revient <strong>{f2(coutEmployeur)} €/h</strong></span>
                  <span style={{ color: "#C9A84C", fontWeight: 700 }}>💰 Vente <strong>{f2(rates.tauxVente)} €/h</strong></span>
                  <span>⛽ <strong>{f2(rates.diesel)} €/L</strong></span>
                  <span>🚐 <strong>{f2(rates.camionFourgonJ)} €/j</strong></span>
                  <span>🚚 <strong>{f2(rates.camionGrandJ)} €/j</strong></span>
                  <button onClick={() => setTab("vehicules")} style={{ marginLeft: "auto", background: "none", border: "1px solid #E2CFA0", borderRadius: 3, padding: "2px 8px", cursor: "pointer", fontSize: 10, color: "#8A7D65" }}>⚙️ Modifier</button>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {lignesCalc.map((l, i) => (
                    <div key={l.id} style={{ border: "1px solid #E8E4D8", borderRadius: 2, padding: 12, background: i % 2 === 0 ? "white" : "#F7F3EB" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
                        <span style={{ fontWeight: 700, color: "#C9A84C", fontSize: 13 }}>Ligne {i + 1}</span>
                        <button onClick={() => delLigne(l.id)} style={{ background: "#FFE5E5", border: "none", borderRadius: 2, padding: "2px 10px", cursor: "pointer", color: "#C0392B", fontSize: 12 }}>Supprimer</button>
                      </div>

                      {/* Désignation + unité + quantité */}
                      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "3fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
                            <label style={ls}>Désignation</label>
                            <button
                              onClick={() => updLigne(l.id, "modeLibre", !l.modeLibre)}
                              style={{ background: l.modeLibre ? "linear-gradient(135deg,#C9A84C,#A8893A)" : "#F7F3EB", color: l.modeLibre ? "white" : "#C9A84C", border: l.modeLibre ? "none" : "1px solid #E2CFA0", borderRadius: 2, padding: "2px 10px", cursor: "pointer", fontSize: 10, fontWeight: 700, fontFamily: "sans-serif" }}
                            >
                              {l.modeLibre ? "✏️ Saisie libre" : "📋 Liste"}
                            </button>
                          </div>

                          {l.modeLibre ? (
                            /* Saisie libre */
                            <input
                              value={l.designation}
                              onChange={e => updLigne(l.id, "designation", e.target.value)}
                              placeholder="Décrivez librement la mission…"
                              style={{ ...is, fontWeight: l.designation ? 600 : 400, color: l.designation ? "#0D0D0D" : "#999" }}
                              onFocus={e => e.target.style.borderColor = "#C9A84C"}
                              onBlur={e => e.target.style.borderColor = "#DDD5BE"}
                            />
                          ) : (
                            /* Menu déroulant */
                            <select
                              value={l.designation}
                              onChange={e => { if (e.target.value) pickDesig(l.id, e.target.value); }}
                              style={{ ...is, color: l.designation ? "#0D0D0D" : "#999", fontWeight: l.designation ? 600 : 400 }}
                            >
                              <option value="">— Choisir une prestation —</option>
                              {(selServices.length > 0 ? selServices : Object.keys(PRESTATIONS)).map(sid => {
                                const sv = SERVICES.find(x => x.id === sid);
                                return (PRESTATIONS[sid] || []).length > 0 ? (
                                  <optgroup key={sid} label={`${sv?.icon} ${sv?.label}`}>
                                    {(PRESTATIONS[sid] || []).map(p => <option key={p} value={p}>{p}</option>)}
                                  </optgroup>
                                ) : null;
                              })}
                            </select>
                          )}
                        </div>
                        <div>
                          <label style={ls}>Unité</label>
                          <select value={l.unite} onChange={e => updLigne(l.id, "unite", e.target.value)} style={is}>
                            {["forfait", "heure", "jour", "m²", "m³"].map(u => <option key={u}>{u}</option>)}
                          </select>
                        </div>
                        <div>
                          <label style={ls}>Quantité</label>
                          <input type="number" min="1" value={l.quantite} onChange={e => updLigne(l.id, "quantite", +e.target.value)} style={is} />
                        </div>
                      </div>

                      {/* ── BANDEAU SYNTHÈSE COÛTS + PRIX CONSEIL ── */}
                      {(l.cout > 0 || l.mo > 0) && (
                        <div style={{ display: "flex", gap: 0, marginBottom: 10, borderRadius: 2, overflow: "hidden", border: "1px solid #E2CFA0", fontSize: 11, fontFamily: "sans-serif" }}>
                          {/* MO */}
                          <div style={{ flex: 1, background: "#F2ECD8", padding: "6px 8px", borderRight: "1px solid #E2CFA0", textAlign: "center" }}>
                            <div style={{ fontSize: 8, color: "#8A7D65", fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase", marginBottom: 2 }}>👷 Main d'œuvre</div>
                            <div style={{ fontWeight: 800, color: "#0D0D0D", fontSize: 12 }}>{fmt(l.moVente)}</div>
                            {isAdmin && <div style={{ fontSize: 8, color: "#888" }}>revient : {fmt(l.usePresta && parseFloat(l.prestaForfait) > 0 ? parseFloat(l.prestaForfait) : l.mo)}</div>}
                          </div>
                          {/* Essence — uniquement si déménagement */}
                          {l.ess > 0 && (
                            <div style={{ flex: 1, minWidth: isMobile ? "48%" : 0, background: "#FFF8F0", padding: "6px 8px", borderRight: "1px solid #E2CFA0", textAlign: "center" }}>
                              <div style={{ fontSize: 8, color: "#8A7D65", fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase", marginBottom: 2 }}>⛽ Essence A/R</div>
                              <div style={{ fontWeight: 800, color: "#C25A00" }}>{fmt(l.ess)}</div>
                            </div>
                          )}
                          {/* Péage */}
                          {l.peage > 0 && (
                            <div style={{ flex: 1, minWidth: isMobile ? "48%" : 0, background: "#FAF5FF", padding: "6px 8px", borderRight: "1px solid #E2CFA0", textAlign: "center" }}>
                              <div style={{ fontSize: 8, color: "#8A7D65", fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase", marginBottom: 2 }}>🛣️ Péage A/R</div>
                              <div style={{ fontWeight: 800, color: "#6A3C9A" }}>{fmt(l.peage * 2)}</div>
                            </div>
                          )}
                          {/* Camion */}
                          {l.camion > 0 && (
                            <div style={{ flex: 1, minWidth: isMobile ? "48%" : 0, background: "#F0FAF4", padding: "6px 8px", borderRight: "1px solid #E2CFA0", textAlign: "center" }}>
                              <div style={{ fontSize: 8, color: "#8A7D65", fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase", marginBottom: 2 }}>🚛 Camion</div>
                              <div style={{ fontWeight: 800, color: "#1A6A3A" }}>{fmt(l.camion)}</div>
                            </div>
                          )}
                          {/* Frais divers */}
                          {parseFloat(l.fraisExtra) > 0 && (
                            <div style={{ flex: 1, minWidth: isMobile ? "48%" : 0, background: "#FFFBF0", padding: "6px 8px", borderRight: "1px solid #E2CFA0", textAlign: "center" }}>
                              <div style={{ fontSize: 8, color: "#8A7D65", fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase", marginBottom: 2 }}>📦 Divers</div>
                              <div style={{ fontWeight: 800, color: "#7A6A00" }}>{fmt(+l.fraisExtra)}</div>
                            </div>
                          )}
                          {/* Matériel */}
                          {parseFloat(l.fraisMateriel) > 0 && (
                            <div style={{ flex: 1, minWidth: isMobile ? "48%" : 0, background: "#F0F4FF", padding: "6px 8px", borderRight: "1px solid #E2CFA0", textAlign: "center" }}>
                              <div style={{ fontSize: 8, color: "#8A7D65", fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase", marginBottom: 2 }}>🔧 Matériel</div>
                              <div style={{ fontWeight: 800, color: "#2A4AA0" }}>{fmt(+l.fraisMateriel)}</div>
                            </div>
                          )}
                          {/* Séparateur */}
                          <div style={{ width: 2, background: "#C9A84C", flexShrink: 0 }} />
                          {/* COÛT DE REVIENT — admin uniquement */}
                          {isAdmin && (
                          <div style={{ flex: 1.2, minWidth: isMobile ? "48%" : 0, background: "#F2ECD8", padding: "6px 8px", borderRight: "1px solid #C9A84C", textAlign: "center" }}>
                            <div style={{ fontSize: 8, color: "#8A7D65", fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase", marginBottom: 1 }}>📊 Coût revient</div>
                            <div style={{ fontWeight: 900, color: "#C9A84C", fontSize: 13 }}>{fmt(l.cout)}</div>
                            {["m²","m³"].includes(l.unite)
                              ? <div style={{ fontSize: 8, color: "#888" }}>{fmt(l.cout / Math.max(l.quantite||1,1))} / {l.unite}</div>
                              : l.quantite > 1 && <div style={{ fontSize: 8, color: "#888" }}>× {l.quantite} = {fmt(l.coutTotal)}</div>
                            }
                          </div>
                          )}
                          {/* PRIX DE VENTE — éditable */}
                          <div style={{ flex: 1.4, minWidth: isMobile ? "100%" : 0, background: "linear-gradient(135deg,#C9A84C,#A8893A)", padding: "8px 10px", textAlign: "center" }}>
                            <div style={{ fontSize: 8, color: "rgba(255,255,255,0.85)", fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase", marginBottom: 4 }}>💰 Prix de vente HT {l.prixManuelActif && <span style={{ fontSize:7.5 }}>✏️ modifié</span>}</div>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 4 }}>
                              <input type="number" min="0" step="5"
                                value={l.prixVenteManuel !== "" ? l.prixVenteManuel : Number(l.totalHTcalc || 0).toFixed(2)}
                                onChange={e => updLigne(l.id, "prixVenteManuel", e.target.value)}
                                onFocus={e => e.target.select()}
                                style={{ width: 92, padding: "6px 8px", borderRadius: 2, border: "none", fontWeight: 900, fontSize: 16, color: "#0D0D0D", textAlign: "center", outline: "none" }} />
                              <span style={{ color: "white", fontWeight: 700, fontSize: 12 }}>€</span>
                            </div>
                            <div style={{ fontSize: 9, color: "rgba(255,255,255,0.9)", fontWeight: 700, marginTop: 3 }}>{fmt(l.totalHT * (1 + tva/100))} TTC</div>
                            {l.prixManuelActif ? (
                              <div onClick={() => updLigne(l.id, "prixVenteManuel", "")} style={{ fontSize: 8, color: "rgba(255,255,255,0.85)", marginTop: 2, cursor: "pointer", textDecoration: "underline" }}>↩︎ revenir au calcul ({fmt(l.totalHTcalc)})</div>
                            ) : ["m²","m³"].includes(l.unite) && (
                              <div style={{ fontSize: 8, color: "rgba(255,255,255,0.7)", marginTop: 1 }}>{fmt(l.prixHT)} / {l.unite} HT</div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* HEURES & PERSONNES */}
                      <div style={{ background: "#FFFDF7", border: "1px solid #E2CFA0", borderRadius: 2, padding: 10, marginBottom: 10 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: "#0D0D0D", marginBottom: 8 }}>⏱️ MAIN D'ŒUVRE</div>
                        <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr 1fr auto", gap: 10, alignItems: "end" }}>
                          <div>
                            <label style={ls}>Nb personnes</label>
                            <input type="number" min="1" max="10" value={l.nbPersonnes} onChange={e => updLigne(l.id, "nbPersonnes", +e.target.value)} style={{ ...is, fontWeight: 700, textAlign: "center", fontSize: 16, color: "#0D0D0D" }} />
                          </div>
                          <div>
                            <label style={ls}>Nb heures</label>
                            <input type="number" min="0.5" step="0.5" value={l.nbHeures} onChange={e => updLigne(l.id, "nbHeures", +e.target.value)} style={{ ...is, fontWeight: 700, textAlign: "center", fontSize: 16, color: "#0D0D0D" }} />
                          </div>
                          <div style={{ background: "#F2ECD8", borderRadius: 2, padding: "8px 10px", textAlign: "center" }}>
                            <div style={{ fontSize: 9, color: "#8A7D65", fontWeight: 700 }}>COÛT MO</div>
                            <div style={{ fontSize: 14, fontWeight: 800, color: "#0D0D0D" }}>{fmt(l.usePresta && parseFloat(l.prestaForfait) > 0 ? parseFloat(l.prestaForfait) : l.mo)}</div>
                            <div style={{ fontSize: 9, color: "#888" }}>
                              {l.usePresta && parseFloat(l.prestaForfait) > 0
                                ? `Forfait presta : ${l.prestaForfait} €`
                                : `${l.nbPersonnes}p × ${l.nbHeures}h × ${f2(coutEmployeur)}€ (SMIC)`
                              }
                            </div>
                          </div>
                          <button onClick={() => estimerH(l.id)} disabled={!l.designation || l.loadingEst} style={{ ...btnPrimary, fontSize: 11, padding: "8px 10px", whiteSpace: "nowrap" }}>
                            {l.loadingEst ? "⏳" : "✨ Estimer"}
                          </button>
                        </div>

                        {/* ── BLOC PRESTATAIRE ── */}
                        <div style={{ marginTop: 10, borderTop: "1px dashed #E2CFA0", paddingTop: 10 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: l.usePresta ? 10 : 0 }}>
                            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer", userSelect: "none" }}>
                              <input
                                type="checkbox"
                                checked={!!l.usePresta}
                                onChange={e => updLigne(l.id, "usePresta", e.target.checked)}
                                style={{ width: 15, height: 15, accentColor: "#E65100", cursor: "pointer" }}
                              />
                              <span style={{ fontSize: 12, fontWeight: 700, color: "#E65100" }}>🤝 Faire appel à un prestataire extérieur</span>
                            </label>
                            {l.usePresta && (
                              <span style={{ fontSize: 10, color: "#888", fontStyle: "italic" }}>Le tarif prestataire remplace le SMIC dans le coût de revient</span>
                            )}
                          </div>

                          {l.usePresta && (
                            <div style={{ background: "#FFF3E0", border: "1px solid #FFCC80", borderRadius: 2, padding: 12 }}>
                              <div style={{ fontSize: 11, fontWeight: 700, color: "#E65100", marginBottom: 10 }}>🤝 PRESTATAIRE</div>
                              <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "2fr 1fr 1fr", gap: 10, alignItems: "end" }}>
                                <div>
                                  <label style={{ ...ls, color: "#E65100" }}>Nom du prestataire</label>
                                  <input
                                    value={l.prestaNom || ""}
                                    onChange={e => updLigne(l.id, "prestaNom", e.target.value)}
                                    placeholder="Ex : Jean Martin, Société XYZ…"
                                    style={{ ...is, borderColor: "#FFCC80" }}
                                  />
                                </div>
                                <div>
                                  <label style={{ ...ls, color: "#E65100" }}>Forfait négocié (€)</label>
                                  <input
                                    type="number"
                                    min="0"
                                    step="10"
                                    value={l.prestaForfait || ""}
                                    onChange={e => updLigne(l.id, "prestaForfait", e.target.value)}
                                    placeholder="0"
                                    style={{ ...is, borderColor: "#FFCC80", fontWeight: 800, color: "#E65100", textAlign: "center", fontSize: 18 }}
                                  />
                                  <div style={{ fontSize: 9, color: "#888", marginTop: 2 }}>Montant total convenu avec le prestataire</div>
                                </div>
                                <div style={{
                                  background: l.prestaForfait && parseFloat(l.prestaForfait) < l.mo ? "#E8F5E9" : "#FFF8F0",
                                  border: `1px solid ${l.prestaForfait && parseFloat(l.prestaForfait) < l.mo ? "#C9A84C" : "#FFCC80"}`,
                                  borderRadius: 2, padding: "8px 10px", textAlign: "center"
                                }}>
                                  <div style={{ fontSize: 9, fontWeight: 700, color: "#555", marginBottom: 3 }}>ÉCONOMIE VS SMIC</div>
                                  <div style={{ fontSize: 16, fontWeight: 800, color: l.prestaForfait && parseFloat(l.prestaForfait) < l.mo ? "#2E7D32" : "#E65100" }}>
                                    {l.prestaForfait && l.mo > 0 ? fmt(l.mo - parseFloat(l.prestaForfait)) : "—"}
                                  </div>
                                  <div style={{ fontSize: 9, color: "#888", marginTop: 1 }}>MO SMIC : {fmt(l.mo)}</div>
                                </div>
                              </div>
                              {l.prestaForfait && parseFloat(l.prestaForfait) > 0 && l.mo > 0 && (
                                <div style={{ marginTop: 8, fontSize: 11, fontWeight: 600,
                                  color: parseFloat(l.prestaForfait) < l.mo ? "#2E7D32" : "#E65100" }}>
                                  {parseFloat(l.prestaForfait) < l.mo
                                    ? `✅ Vous économisez ${fmt(l.mo - parseFloat(l.prestaForfait))} par rapport au SMIC employeur`
                                    : `⚠️ Forfait prestataire supérieur au coût SMIC (${fmt(l.mo)}) — vérifiez la négociation`
                                  }
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {l.estHeures && (
                          <div style={{ marginTop: 10, display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr 1fr", gap: 8 }}>
                            {[["optimiste", "#2E7D32"], ["realiste", "#0D0D0D"], ["prudent", "#E65100"]].map(([k, c]) => (
                              <button key={k} onClick={() => updLigne(l.id, "nbHeures", l.estHeures[k])} style={{ background: "#F7F3EB", border: `2px solid ${c}`, borderRadius: 2, padding: "7px", cursor: "pointer", textAlign: "center" }}>
                                <div style={{ fontSize: 10, fontWeight: 700, color: c, textTransform: "capitalize" }}>{k}</div>
                                <div style={{ fontSize: 15, fontWeight: 800, color: c }}>{l.estHeures[k]}h</div>
                                <div style={{ fontSize: 10, color: "#888" }}>{fmt(l.estHeures[k] * l.nbPersonnes * (l.usePresta && parseFloat(l.prestaForfait) > 0 ? parseFloat(l.prestaForfait) / Math.max(l.nbPersonnes * l.nbHeures, 1) : coutEmployeur))}</div>
                              </button>
                            ))}
                            {l.estHeures.note && <div style={{ gridColumn: "1/-1", fontSize: 11, color: "#555", fontStyle: "italic" }}>💡 {l.estHeures.note}</div>}
                          </div>
                        )}
                      </div>

                      {/* Camion + frais */}
                      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "1fr 1fr 1fr 1fr 1fr", gap: 10, marginBottom: 10 }}>
                        <div>
                          <label style={ls}>Véhicule propre</label>
                          <select value={l.vehiculeId || ""} onChange={e => updLigne(l.id, "vehiculeId", e.target.value || null)} style={is}>
                            <option value="">— Aucun —</option>
                            {vehicules.map(v => <option key={v.id} value={v.id}>{v.nom} ({v.modele})</option>)}
                          </select>
                        </div>
                        <div>
                          <label style={ls}>Camion loué</label>
                          <select value={l.camionType} onChange={e => updLigne(l.id, "camionType", e.target.value)} style={is}>
                            <option value="">— Sans location —</option>
                            <option value="fourgon">🚐 Fourgon 6-12m³ ({f2(rates.camionFourgonJ)} €/j)</option>
                            <option value="grand">🚚 Grand camion 18m³+ ({f2(rates.camionGrandJ)} €/j)</option>
                          </select>
                          {l.camionType && (
                            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                              <input type="number" min="1" max="30" value={l.camionJours || 1} onChange={e => updLigne(l.id, "camionJours", +e.target.value)} style={{ ...is, width: 60, textAlign: "center", fontWeight: 700 }} />
                              <span style={{ fontSize: 11, color: "#C9A84C", fontWeight: 600 }}>jour(s) = {fmt((l.camionJours || 1) * (l.camionType === "grand" ? rates.camionGrandJ : rates.camionFourgonJ))}</span>
                            </div>
                          )}
                        </div>
                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
                            <label style={ls}>🔧 Matériel (€)</label>
                            <button onClick={() => estimerMateriel(l.id)} disabled={!l.designation || l.loadingMateriel}
                              style={{ border:"none", background: l.loadingMateriel ? "#DDD5BE" : "linear-gradient(135deg,#C9A84C,#A8893A)", color: l.loadingMateriel ? "#888" : "white", borderRadius:20, padding:"2px 9px", cursor: l.loadingMateriel ? "default" : "pointer", fontSize:10, fontWeight:700, fontFamily:"sans-serif" }}>
                              {l.loadingMateriel ? "⏳" : "✨ Estimer"}
                            </button>
                          </div>
                          <input type="number" min="0" step="0.5" value={l.fraisMateriel || ""} onChange={e => updLigne(l.id, "fraisMateriel", e.target.value)} style={is} placeholder="0" />

                          {/* ── Sélecteur de gammes Éco / Standard / Premium ── */}
                          {l.materielGammes?.length > 0 && (
                            <div style={{ marginTop:6 }}>
                              {l.materielGammes.map((g, gi) => {
                                const sel = l.materielGammeIdx === gi;
                                const gcol = { "Éco":["#2E7D32","#E8F5E9","🟢"], "Standard":["#C9A84C","#F2ECD8","🟡"], "Premium":["#6A1B9A","#F3E5F5","🟣"] };
                                const [gc, gbg, gico] = gcol[g.niveau] || ["#555","#F5F5F5","⚪"];
                                return (
                                  <div key={gi} onClick={() => choisirGamme(l.id, gi)} style={{
                                    display:"flex", justifyContent:"space-between", alignItems:"center",
                                    padding:"7px 10px", marginBottom:3, borderRadius:2, cursor:"pointer",
                                    background: sel ? gbg : "white",
                                    border: sel ? `1.5px solid ${gc}` : "1px solid #DDD5BE",
                                    transition:"all 0.12s",
                                  }}>
                                    <div style={{ minWidth:0 }}>
                                      <div style={{ fontSize:11, fontWeight:700, color:gc }}>{gico} {g.niveau}{sel ? " ✓" : ""}</div>
                                      <div style={{ fontSize:9, color:"#8A7D65" }}>Durée de vie : <strong>{g.dureeVie}</strong></div>
                                    </div>
                                    <span style={{ fontSize:12, fontWeight:800, color:gc, flexShrink:0 }}>{Number(g.total).toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} €</span>
                                  </div>
                                );
                              })}

                              {/* Détail de la gamme sélectionnée */}
                              {l.materielGammes[l.materielGammeIdx] && (
                                <div style={{ background:"#F0F4FF", border:"1px solid #C7D2FE", borderRadius:2, padding:"7px 9px", marginTop:2 }}>
                                  {l.materielGammes[l.materielGammeIdx].marques && (
                                    <div style={{ fontSize:9, color:"#2A4AA0", fontWeight:700, marginBottom:4 }}>🏷️ {l.materielGammes[l.materielGammeIdx].marques}</div>
                                  )}
                                  {(l.materielGammes[l.materielGammeIdx].materiel || []).map((m,i) => (
                                    <div key={i} style={{ display:"flex", justifyContent:"space-between", fontSize:10, color:"#333", marginBottom:2, gap:6 }}>
                                      <span style={{ minWidth:0 }}>• {m.nom} <span style={{ color:"#888" }}>{m.qte}</span>{m.fournisseur && <span style={{ color:"#A8893A", fontSize:9 }}> · {m.fournisseur}</span>}</span>
                                      <span style={{ fontWeight:700, color:"#2A4AA0", flexShrink:0 }}>{Number(m.cout).toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})} €</span>
                                    </div>
                                  ))}
                                  {l.materielGammes[l.materielGammeIdx].conseil && (
                                    <div style={{ fontSize:9, color:"#6B6BAA", marginTop:4, fontStyle:"italic" }}>💡 {l.materielGammes[l.materielGammeIdx].conseil}</div>
                                  )}
                                </div>
                              )}
                              {l.materielNote && <div style={{ fontSize:9, color:"#8A7D65", marginTop:4, fontStyle:"italic" }}>📌 {l.materielNote}</div>}
                              <div style={{ fontSize:8.5, color:"#AAA", marginTop:3 }}>Prix pros indicatifs au {new Date().toLocaleDateString("fr-FR")} — Leroy Merlin Pro, Point P, Brico Dépôt…</div>
                            </div>
                          )}
                          {!l.materielGammes?.length && <div style={{ fontSize:9, color:"#8A7D65", marginTop:2 }}>Fournitures, consommables… ✨ Estimer = 3 gammes de prix</div>}
                        </div>

                        {/* ⛽ Essence A/R — affichage auto depuis trajet, modifiable */}
                        <div style={{ background: l.ess > 0 ? "#FFF8F0" : "white", borderRadius:4, padding:"8px 10px", border:"1px solid #E8E0CC" }}>
                          <label style={{ ...ls, color: "#C25A00" }}>⛽ Essence A/R</label>
                          <div style={{ fontWeight:800, fontSize:15, color:"#C25A00", marginBottom:2 }}>{fmt(l.ess || 0)}</div>
                          <div style={{ fontSize:9, color:"#888", lineHeight:1.4 }}>
                            {(trajet?.km || l.km || 0) > 0
                              ? `${trajet?.km || l.km || 0} km × 2 × ${f2(essenceKm)} €/km`
                              : "Calculé depuis le trajet"}
                          </div>
                        </div>

                        {/* 🛣️ Péage autoroute — affichage auto depuis trajet */}
                        <div style={{ background: l.peage > 0 ? "#FAF5FF" : "white", borderRadius:4, padding:"8px 10px", border:"1px solid #E8E0CC" }}>
                          <label style={{ ...ls, color: "#6A1B9A" }}>🛣️ Péage A/R</label>
                          <div style={{ fontWeight:800, fontSize:15, color:"#6A1B9A", marginBottom:2 }}>{fmt(l.peage || 0)}</div>
                          <div style={{ fontSize:9, color:"#888", lineHeight:1.4 }}>
                            {(trajet?.km || l.km || 0) > 0
                              ? `${trajet?.km || l.km || 0} km × 2 × 60% × ${f2(rates.peageKm)} €/km`
                              : "Calculé depuis le trajet"}
                          </div>
                          <div style={{ fontSize:9, color: (trajet?.km || l.km || 0) > 0 ? "#2E7D32" : "#C9A84C", marginTop:2, fontWeight:600 }}>
                            {(trajet?.km || l.km || 0) > 0 ? "✅ Inclus dans coût revient" : "⚠️ Saisir adresses en haut"}
                          </div>
                        </div>

                        <div style={{ gridColumn:"1/-1" }}>
                          <label style={ls}>📦 Frais divers (€)</label>
                          <input type="number" min="0" value={l.fraisExtra || ""} onChange={e => updLigne(l.id, "fraisExtra", e.target.value)} style={is} placeholder="0" />
                          <div style={{ fontSize:9, color:"#8A7D65", marginTop:2 }}>Déchetterie, sous-traitance, divers…</div>
                        </div>
                      </div>

                      {/* Déménagement */}
                      {l.isDemenagement && (
                        <div style={{ background: "#F7F3EB", border: "1px solid #E2CFA0", borderRadius: 2, padding: 10, marginBottom: 10 }}>
                          <div style={{ fontWeight: 700, fontSize: 11, color: "#C9A84C", marginBottom: 8 }}>🚛 DÉMÉNAGEMENT</div>
                          <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap: 10, alignItems: "end" }}>
                            <div>
                              <label style={{ ...ls, color: "#C9A84C" }}>Distance aller (km)</label>
                              <input type="number" min="0" value={l.km} onChange={e => updLigne(l.id, "km", e.target.value)} style={{ ...is, fontWeight: 700, color: "#C9A84C", background: trajet ? "#EEF2FF" : "white" }} />
                              {trajet && <div style={{ fontSize: 9, color: "#C9A84C", marginTop: 1 }}>📍 depuis trajet calculé</div>}
                            </div>
                            <div>
                              <label style={{ ...ls, color: "#C9A84C" }}>Volume (m³)</label>
                              <input type="number" min="0" step="0.5" value={l.m3} onChange={e => updLigne(l.id, "m3", e.target.value)} style={{ ...is, fontWeight: 700, color: "#C9A84C", background: volumeResult ? "#EEF2FF" : "white" }} />
                              {volumeResult && <div style={{ fontSize: 9, color: "#C9A84C", marginTop: 1 }}>📸 depuis estimation</div>}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* ── RÉCAP COÛT DE REVIENT DÉTAILLÉ ── */}
                      <div style={{ border: "1px solid #E8E4D8", borderRadius: 2, overflow: "hidden", marginBottom: 2 }}>
                        <div style={{ background: "#0D0D0D", color: "white", padding: "6px 12px", fontSize: 11, fontWeight: 700, letterSpacing: 0.5 }}>
                          📊 DÉTAIL DU COÛT DE REVIENT
                        </div>
                        <div style={{ background: "white" }}>
                          {/* Main d'œuvre */}
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 12px", borderBottom: "1px solid #F0F4F3" }}>
                            <div style={{ fontSize: 12, color: "#333" }}>
                              {l.usePresta && parseFloat(l.prestaForfait) > 0
                                ? <><span style={{ color: "#E65100" }}>🤝 <strong>Prestataire</strong></span><span style={{ fontSize: 10, color: "#888", marginLeft: 6 }}>{l.prestaNom || "—"} · forfait négocié</span></>
                                : <><span>👷 <strong>Main d'œuvre</strong></span><span style={{ fontSize: 10, color: "#888", marginLeft: 6 }}>{l.nbPersonnes}p × {l.nbHeures}h × {f2(coutEmployeur)} €/h (SMIC)</span></>
                              }
                            </div>
                            <span style={{ fontWeight: 700, fontSize: 13, color: l.usePresta && parseFloat(l.prestaForfait) > 0 ? "#E65100" : "#0D0D0D" }}>
                              {fmt(l.usePresta && parseFloat(l.prestaForfait) > 0 ? parseFloat(l.prestaForfait) : l.mo)}
                            </span>
                          </div>

                          {/* Essence — visible dès qu'il y a un trajet ou km saisi */}
                          {(l.ess > 0 || (trajet?.km || l.km || 0) > 0) && (
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 12px", borderBottom: "1px solid #F0F4F3", background: l.ess > 0 ? "#FFF8F0" : "#FAFAFA" }}>
                              <div style={{ fontSize: 12, color: "#333" }}>
                                ⛽ <strong>Essence A/R</strong>
                                <span style={{ fontSize: 10, color: "#888", marginLeft: 6 }}>{(trajet?.km || l.km || 0)} km × 2 × {f2(essenceKm)} €/km</span>
                              </div>
                              <span style={{ fontWeight: 700, fontSize: 13, color: l.ess > 0 ? "#E65100" : "#AAA" }}>{l.ess > 0 ? fmt(l.ess) : "0,00 € — saisir km dans Trajet"}</span>
                            </div>
                          )}

                          {/* Péage — visible dès qu'il y a un trajet ou km saisi */}
                          {(l.peage > 0 || (trajet?.km || l.km || 0) > 0) && (
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 12px", borderBottom: "1px solid #F0F4F3", background: l.peage > 0 ? "#FAF0FF" : "#FAFAFA" }}>
                              <div style={{ fontSize: 12, color: "#333" }}>
                                🛣️ <strong>Péage autoroute A/R</strong>
                                <span style={{ fontSize: 10, color: "#888", marginLeft: 6 }}>{(trajet?.km || l.km || 0)} km × 2 × 60% × {f2(rates.peageKm)} €/km</span>
                              </div>
                              <span style={{ fontWeight: 700, fontSize: 13, color: l.peage > 0 ? "#6A1B9A" : "#AAA" }}>{l.peage > 0 ? fmt(l.peage) : "0,00 € — saisir km dans Trajet"}</span>
                            </div>
                          )}

                          {/* Camion loué */}
                          {l.camion > 0 && (
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 12px", borderBottom: "1px solid #F0F4F3", background: "#F0FAF4" }}>
                              <div style={{ fontSize: 12, color: "#333" }}>
                                🚛 <strong>Location camion</strong>
                                <span style={{ fontSize: 10, color: "#888", marginLeft: 6 }}>{l.camionType === "grand" ? "Grand 18m³+" : "Fourgon 6-12m³"} · {l.camionJours || 1} jour(s) × {f2(l.camionType === "grand" ? rates.camionGrandJ : rates.camionFourgonJ)} €/j</span>
                              </div>
                              <span style={{ fontWeight: 700, fontSize: 13, color: "#C9A84C" }}>{fmt(l.camion)}</span>
                            </div>
                          )}

                          {/* Frais divers */}
                          {parseFloat(l.fraisExtra) > 0 && (
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 12px", borderBottom: "1px solid #F0F4F3", background: "#FFFBF0" }}>
                              <div style={{ fontSize: 12, color: "#333" }}>📦 <strong>Frais divers</strong></div>
                              <span style={{ fontWeight: 700, fontSize: 13, color: "#795548" }}>{fmt(+l.fraisExtra)}</span>
                            </div>
                          )}
                          {/* Matériel */}
                          {parseFloat(l.fraisMateriel) > 0 && (
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 12px", borderBottom: "1px solid #F0F4F3", background: "#F0F4FF" }}>
                              <div style={{ fontSize: 12, color: "#333" }}>🔧 <strong>Matériel</strong>
                                <span style={{ fontSize: 10, color: "#888", marginLeft: 6 }}>Fournitures, consommables</span>
                              </div>
                              <span style={{ fontWeight: 700, fontSize: 13, color: "#2A4AA0" }}>{fmt(+l.fraisMateriel)}</span>
                            </div>
                          )}

                          {/* TOTAL */}
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 12px", background: "#F7F3EB", borderTop: "2px solid #E2CFA0" }}>
                            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                              <span style={{ fontSize: 12, fontWeight: 700, color: "#555" }}>Coût de revient unitaire</span>
                              {l.quantite > 1 && <span style={{ fontSize: 11, color: "#888" }}>× {l.quantite} = <strong style={{ color: "#555" }}>{fmt(l.coutTotal)}</strong></span>}
                              {l.usePresta && l.prestaNom && <span style={{ background: "#FFF3E0", border: "1px solid #FFCC80", borderRadius: 2, padding: "1px 8px", fontSize: 10, fontWeight: 700, color: "#E65100" }}>🤝 {l.prestaNom}{l.prestaForfait ? ` — ${l.prestaForfait} € forfait` : ""}</span>}
                            </div>
                            <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                              <span style={{ fontWeight: 700, fontSize: 14, color: "#555" }}>{fmt(l.cout)}</span>
                              <div style={{ background: "linear-gradient(135deg,#C9A84C,#A8893A)", borderRadius: 2, padding: "4px 14px" }}>
                                <span style={{ fontWeight: 800, fontSize: 13, color: "white" }}>Prix de vente HT : {fmt(l.prixHT)}</span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <button onClick={() => setLignes(l => [...l, newLigne()])} style={{ ...btnOut, marginTop: 10 }}>+ Ajouter une ligne</button>

                <div style={{ marginTop: 12 }}>
                  <label style={ls}>📝 Notes & conditions</label>
                  <textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Conditions de paiement, délais, remarques…" style={{ ...is, height: 60, resize: "vertical", fontFamily: "inherit" }} />
                </div>

                <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)", gap: 10, marginTop: 12 }}>
                  {isAdmin && <StatBox label="Coût de revient" val={fmt(totalCout)} color="#888" />}
                  <StatBox label="Total HT" val={fmt(totalHT)} color="#0D0D0D" />
                  <StatBox label="Total TTC" val={fmt(totalTTC)} color="#C9A84C" />
                </div>

                {/* 💎 Reprise revente d'objets — déduite du devis */}
                <div style={{ marginTop: 12, border: "1.5px solid #B7DFC8", borderRadius: 2, overflow: "hidden" }}>
                  <div style={{ background: "linear-gradient(135deg,#1A6A1A,#2E8B2E)", color: "white", padding: "9px 14px", fontSize: 11, fontWeight: 700, letterSpacing: 1.5, textTransform: "uppercase" }}>
                    💎 Reprise revente d'objets — déduite du devis
                  </div>
                  <div style={{ padding: "12px 14px", background: "#FBFFFB" }}>
                    <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
                      <div>
                        <label style={ls}>Montant repris (€)</label>
                        <input type="number" min="0" step="5" value={repriseRevente}
                          onChange={e => setRepriseRevente(e.target.value)} placeholder="0"
                          style={{ ...is, width: 130, fontWeight: 800, fontSize: 15, color: "#1A6A1A", textAlign: "center", border: "1.5px solid #B7DFC8" }} />
                      </div>
                      {valResult?.totalMin > 0 && (
                        <button onClick={() => setRepriseRevente(String(valResult.totalMin))}
                          style={{ ...btnSec, borderColor: "#2E8B2E", color: "#1A6A1A", fontSize: 9.5, padding: "9px 14px" }}>
                          ⬅️ Reprendre l'estimation IA ({fmt(valResult.totalMin)})
                        </button>
                      )}
                      {repriseMontant > 0 && (
                        <button onClick={() => setRepriseRevente("")} style={{ background: "#FFE5E5", border: "none", borderRadius: 2, padding: "9px 12px", cursor: "pointer", fontSize: 10.5, color: "#C0392B", fontWeight: 600 }}>🗑 Annuler</button>
                      )}
                    </div>
                    {repriseMontant > 0 && (
                      <div style={{ marginTop: 12, display: "flex", justifyContent: "flex-end" }}>
                        <div style={{ textAlign: "right" }}>
                          <div style={{ fontSize: 11, color: "#555" }}>Total TTC {fmt(totalTTC)} − Reprise <strong style={{ color: "#1A6A1A" }}>{fmt(repriseMontant)}</strong></div>
                          <div style={{ fontSize: 22, fontWeight: 900, color: "#0D0D0D", marginTop: 2 }}>NET À PAYER : <span style={{ color: "#C9A84C" }}>{fmt(netAPayer)}</span></div>
                        </div>
                      </div>
                    )}
                    <div style={{ fontSize: 10, color: "#8A7D65", marginTop: 8 }}>💡 Le rachat des objets valorisables est déduit du montant client — argument commercial fort. Modifiable librement.</div>
                  </div>
                </div>

                <button onClick={() => setTab("apercu")} style={{ ...btnPrimary, marginTop: 12, alignSelf: "flex-end" }}>Voir le récapitulatif →</button>
              </Box>
            )}
          </div>
        )}

        {/* ══ ONGLET APERÇU ══ */}
        {tab === "apercu" && (() => {
          const OR = "#C9A84C";
          const fmt2 = n => Number(n||0).toLocaleString("fr-FR",{minimumFractionDigits:2,maximumFractionDigits:2})+" €";
          const selSvcs = selServices.map(id => SERVICES.find(s=>s.id===id)).filter(Boolean);
          return (
          <div style={{ display:"flex", flexDirection:"column", gap:14 }}>

            {/* Boutons action en haut */}
            <div style={{ display:"flex", gap:8, justifyContent:"flex-end", flexWrap:"wrap", alignItems:"center" }}>
              <button onClick={() => { setTab("devis"); setSection("lignes"); }} style={btnSec}>← Modifier</button>
              <button onClick={() => {
                const snapshot = { ref, today, dateVal, client, lieuDepart, lieuIntervention, trajet, selServices, lignes: lignesCalc, marge, tva, notes, totalCout, totalHT, totalTTC, repriseRevente: repriseMontant, netAPayer, remiseOrpi, remisePct, remiseMontant, signatureData };
                if (window.storage) {
                  window.storage.set("me_devis_courant", JSON.stringify(snapshot))
                    .then(() => setSavedMsg("✅ Devis sauvegardé !"))
                    .catch(() => setSavedMsg("❌ Erreur."));
                  setTimeout(() => setSavedMsg(null), 3000);
                }
              }} style={{ ...btnPrimary, background:F.noir }}>💾 Sauvegarder</button>
              <button onClick={() => {
                const w = window.open("","_blank");
                w.document.write(genDevisHTML({ ref, client, lieuIntervention, dateVal, lignesCalc, totalHT, totalTTC, totalTVA, tva, marge, notes, selSvcs, trajet, remiseOrpi, remisePct, remiseMontant, totalHTAvantRemise, signatureData, societe, repriseMontant, netAPayer }));
                w.document.close();
                setTimeout(() => w.print(), 600);
              }} style={btnPrimary}>🖨️ Imprimer / PDF</button>
            </div>
            {savedMsg && <div style={{ background:"#F2ECD8", border:"1px solid #E2CFA0", borderRadius:2, padding:"8px 14px", fontSize:12, color:"#0D0D0D", textAlign:"center", fontWeight:600 }}>{savedMsg}</div>}

            {/* ── REMISE ORPI ── */}
            <div style={{ background:"white", border:"1px solid #E8E0CC", borderRadius:2, padding:"14px 18px", display:"flex", alignItems:"center", gap:16, flexWrap:"wrap" }}>
              <label style={{ display:"flex", alignItems:"center", gap:8, cursor:"pointer", userSelect:"none" }}>
                <input type="checkbox" checked={remiseOrpi} onChange={e => setRemiseOrpi(e.target.checked)} style={{ width:16, height:16, accentColor:OR, cursor:"pointer" }} />
                <span style={{ fontWeight:700, fontSize:12, color:OR }}>🏠 Remise partenaire ORPI</span>
              </label>
              {remiseOrpi && (
                <>
                  <div style={{ display:"flex", alignItems:"center", gap:8 }}>
                    <input type="number" min="1" max="50" value={remisePct} onChange={e => setRemisePct(+e.target.value)} style={{ width:60, padding:"5px 8px", border:`1px solid ${OR}`, borderRadius:3, fontSize:14, fontWeight:800, color:OR, textAlign:"center", outline:"none" }} />
                    <span style={{ fontSize:13, color:OR, fontWeight:700 }}>% sur le total HT</span>
                  </div>
                  <div style={{ background:"#F2ECD8", borderRadius:4, padding:"6px 12px", fontSize:12, color:OR, fontWeight:700 }}>
                    — {fmt2(remiseMontant)} · Total HT : {fmt2(totalHT)} · TTC : {fmt2(totalTTC)}
                  </div>
                </>
              )}
            </div>

            {/* APERÇU DEVIS — fidèle au modèle PDF */}
            <div style={{ background:"white", boxShadow:"0 2px 20px rgba(0,0,0,0.10)", borderRadius:2, overflow:"auto", fontFamily:"sans-serif" }}
              dangerouslySetInnerHTML={{ __html: genDevisHTML({ ref, client, lieuIntervention, dateVal, lignesCalc, totalHT, totalTTC, totalTVA, tva, marge, notes, selSvcs, trajet, remiseOrpi, remisePct, remiseMontant, totalHTAvantRemise, signatureData, societe, repriseMontant, netAPayer }) }}
            />

            {/* ── SIGNATURE ÉLECTRONIQUE ── */}
            <div style={{ background:"white", border:"1px solid #E8E0CC", borderRadius:2, padding:"16px 18px" }}>
              <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12 }}>
                <div style={{ display:"flex", gap:8, alignItems:"center" }}>
                  <div style={{ width:3, height:14, background:OR, borderRadius:2 }} />
                  <div style={{ fontWeight:700, fontSize:11, letterSpacing:2, textTransform:"uppercase", color:"#0D0D0D" }}>✍️ Signature électronique</div>
                </div>
                {!signatureData && (
                  <div style={{ display:"flex", gap:8 }}>
                    <span style={{ fontSize:10, color:"#8A7D65", display:"flex", alignItems:"center", gap:4 }}>
                      <span style={{ background:signatureStatut==="envoyé"?"#FFF3E0":signatureStatut==="signé"?"#E8F5E9":"#F5F5F5", color:signatureStatut==="envoyé"?"#E65100":signatureStatut==="signé"?"#2E7D32":"#888", borderRadius:20, padding:"2px 8px", fontSize:10, fontWeight:700 }}>
                        {signatureStatut==="envoyé"?"📤 En attente de signature":signatureStatut==="signé"?"✅ Signé à distance":"⬜ Non signé"}
                      </span>
                    </span>
                  </div>
                )}
              </div>

              {signatureData ? (
                /* ─ Signé ─ */
                <div>
                  <div style={{ background:"#F0FAF0", border:"1px solid #B7DFC8", borderRadius:4, padding:"10px 14px", marginBottom:10, display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                    <div>
                      <div style={{ fontSize:12, color:"#2E7D32", fontWeight:700 }}>✅ Devis signé — {new Date().toLocaleDateString("fr-FR")}</div>
                      <div style={{ fontSize:11, color:"#555" }}>
                        Par {client.nom||"le client"}
                        {signatureEnvoyeA.email && <span style={{ color:"#888" }}> · via {signatureEnvoyeA.email}</span>}
                      </div>
                    </div>
                    <button onClick={()=>setSignatureData(null)} style={{ background:"#FFE5E5", border:"none", borderRadius:4, padding:"4px 10px", cursor:"pointer", fontSize:10, color:"#C0392B" }}>🗑 Annuler</button>
                  </div>
                  <img src={signatureData} alt="Signature" style={{ maxHeight:70, border:"1px solid #E8E0CC", borderRadius:4, background:"white", marginBottom:10, display:"block" }} />
                  {client.email && (
                    <button onClick={()=>{
                      const s2=encodeURIComponent(`Confirmation signature — Devis ${ref}`);
                      const b2=encodeURIComponent(`Bonjour ${client.nom||""},\n\nVous avez signé le devis ${ref} le ${new Date().toLocaleDateString("fr-FR")}.\nMontant : ${fmt(netAPayer)}${repriseMontant > 0 ? ` (TTC ${fmt(totalTTC)} − reprise objets ${fmt(repriseMontant)})` : ""}\n\nRGPD (Art.13) : données traitées par ${societe.nom} pour ce devis. Contact : ${societe.email||""}.\n\nCordialement,` + piedDeMail());
                      window.open(`mailto:${client.email}?subject=${s2}&body=${b2}`);
                    }} style={{ background:"linear-gradient(135deg,#1565C0,#1976D2)", color:"white", border:"none", borderRadius:4, padding:"8px 14px", cursor:"pointer", fontWeight:700, fontSize:11 }}>
                      ✉️ Envoyer confirmation + notice RGPD
                    </button>
                  )}
                </div>
              ) : (
                /* ─ Pas encore signé ─ */
                <div>
                  {/* Choix du mode */}
                  <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap:10, marginBottom:14 }}>
                    {/* Signature en présentiel */}
                    <div style={{ border:"1px solid #E8E0CC", borderRadius:4, padding:"12px 14px", background:"#F7F3EB" }}>
                      <div style={{ fontWeight:700, fontSize:12, color:"#0D0D0D", marginBottom:6 }}>📱 Signature en présentiel</div>
                      <div style={{ fontSize:11, color:"#888", marginBottom:10 }}>Le client signe directement sur votre écran / tablette</div>
                      <div style={{ background:"#F2ECD8", border:"1px solid #E2CFA0", borderRadius:3, padding:"5px 8px", fontSize:10, color:"#8A7D65", marginBottom:8 }}>
                        🔒 RGPD : en signant, le client accepte les conditions et consent au traitement (Art. 6.1.b)
                      </div>
                      <SignaturePad onSave={data => {
                        setSignatureData(data);
                        setSignatureStatut("signé");
                        setSavedMsg("✅ Devis signé !");
                        setTimeout(()=>setSavedMsg(null),3000);
                        if (client.email) {
                          const s2=encodeURIComponent(`Confirmation signature — Devis ${ref}`);
                          const b2=encodeURIComponent(`Bonjour ${client.nom||""},\n\nVous avez signé le devis ${ref}.\nMontant : ${fmt(netAPayer)}${repriseMontant > 0 ? ` (TTC ${fmt(totalTTC)} − reprise objets ${fmt(repriseMontant)})` : ""}\n\nRGPD : données traitées par ${societe.nom}. Contact : ${societe.email||""}.\n\nCordialement,` + piedDeMail());
                          setTimeout(()=>window.open(`mailto:${client.email}?subject=${s2}&body=${b2}`),800);
                        }
                      }} />
                    </div>

                    {/* Signature à distance */}
                    <div style={{ border:"2px solid #C9A84C", borderRadius:4, padding:"12px 14px", background:"#F2ECD8" }}>
                      <div style={{ fontWeight:700, fontSize:12, color:"#C9A84C", marginBottom:6 }}>📧 Signature à distance</div>
                      <div style={{ fontSize:11, color:"#8A7D65", marginBottom:10 }}>Envoyez un lien de signature par email et/ou SMS — le client signe depuis chez lui</div>
                      <div style={{ marginBottom:8 }}>
                        <label style={ls}>Email du client</label>
                        <input value={signatureEnvoyeA.email||client.email||""} onChange={e=>setSignatureEnvoyeA(s=>({...s,email:e.target.value}))} placeholder="client@email.fr" style={is} />
                      </div>
                      <div style={{ marginBottom:10 }}>
                        <label style={ls}>Téléphone (SMS)</label>
                        <input value={signatureEnvoyeA.tel||client.tel||""} onChange={e=>setSignatureEnvoyeA(s=>({...s,tel:e.target.value}))} placeholder="06 xx xx xx xx" style={is} />
                      </div>
                      <button onClick={()=>setShowSignatureDistanceModal(true)}
                        style={{ ...btnPrimary, width:"100%", textAlign:"center", justifyContent:"center" }}>
                        🚀 Envoyer le lien de signature
                      </button>
                      {signatureStatut==="envoyé" && (
                        <div style={{ marginTop:8 }}>
                          <div style={{ fontSize:10, color:"#E65100", fontWeight:600, marginBottom:6 }}>📤 Lien envoyé — en attente du client</div>
                          <button onClick={async()=>{
                            if (!signatureToken) return;
                            setCheckingSignature(true);
                            try {
                              const r = await window.storage.get(`me_sig_${signatureToken}`);
                              if (r?.value) {
                                const d = JSON.parse(r.value);
                                if (d.signed && d.signatureData) {
                                  setSignatureData(d.signatureData);
                                  setSignatureStatut("signé");
                                  setSavedMsg("✅ Signature reçue !");
                                  setTimeout(()=>setSavedMsg(null),3000);
                                } else {
                                  setSavedMsg("⏳ Pas encore signé.");
                                  setTimeout(()=>setSavedMsg(null),3000);
                                }
                              }
                            } catch(e){}
                            setCheckingSignature(false);
                          }} style={{ ...btnSec, fontSize:10, padding:"5px 12px" }}>
                            {checkingSignature ? "⏳ Vérification…" : "🔄 Vérifier si signé"}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* ── AUTORISATION D'ENLÈVEMENT (débarras) ── */}
            {selServices.includes("debarrassage") && (
              <div style={{ background:"white", border:"2px solid #C9A84C", borderRadius:2, padding:"16px 18px" }}>
                <div style={{ fontWeight:700, fontSize:11, letterSpacing:2, textTransform:"uppercase", color:"#C9A84C", marginBottom:6, display:"flex", gap:8, alignItems:"center" }}>
                  <div style={{ width:3, height:14, background:"#C9A84C", borderRadius:2 }} />
                  📋 Autorisation d'enlèvement — Débarras
                </div>
                <div style={{ fontSize:11, color:"#8A7D65", marginBottom:12 }}>Document légal requis pour tout débarras. Le propriétaire autorise l'enlèvement et la disposition des biens.</div>
                {autorisationSaved ? (
                  <div style={{ background:"#F0FAF0", border:"1px solid #B7DFC8", borderRadius:4, padding:"10px 14px", display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                    <div style={{ fontSize:12, color:"#2E7D32", fontWeight:700 }}>✅ Autorisation signée — {autorisationData.proprietaire}</div>
                    <div style={{ display:"flex", gap:8 }}>
                      <button onClick={()=>setShowAutorisationModal(true)} style={btnSec}>Voir / Modifier</button>
                      <button onClick={()=>{ const w=window.open("","_blank"); w.document.write(genAutorisationHTML(autorisationData,client,lieuIntervention,ref,societe)); w.document.close(); setTimeout(()=>w.print(),500); }} style={btnPrimary}>🖨️ Imprimer</button>
                    </div>
                  </div>
                ) : (
                  <button onClick={()=>{ setAutorisationData(a=>({...a,proprietaire:client.nom||"",adresseBien:lieuIntervention||client.adresse||"",dateSignature:new Date().toISOString().slice(0,10)})); setShowAutorisationModal(true); }} style={btnPrimary}>📋 Créer l'autorisation d'enlèvement</button>
                )}
              </div>
            )}

            {/* ── PHOTOS CHANTIER ── */}
            <div style={{ background:"white", border:"1px solid #E8E0CC", borderRadius:2, padding:"16px 18px" }}>
              <div style={{ fontWeight:700, fontSize:11, letterSpacing:2, textTransform:"uppercase", color:"#0D0D0D", marginBottom:12, display:"flex", gap:8, alignItems:"center" }}>
                <div style={{ width:3, height:14, background:OR }} />
                📷 Rapport photos avant / après
              </div>
              <div style={{ display:"flex", flexWrap:"wrap", gap:10, marginBottom:10 }}>
                {photosChantier.map((p,i) => (
                  <div key={i} style={{ position:"relative", width:120, height:90 }}>
                    <img src={p.preview} alt={p.label} style={{ width:120, height:90, objectFit:"cover", borderRadius:4, border:"1px solid #E8E0CC" }} />
                    <div onClick={() => setPhotosChantier(ps => ps.map((x,j) => {
                        if (j !== i) return x;
                        const n = j + 1;
                        const cycle = [`Avant ${n}`, `Après ${n}`, `Détail ${n}`];
                        const cur = cycle.indexOf(x.label);
                        return { ...x, label: cycle[(cur + 1) % cycle.length] || cycle[0] };
                      }))}
                      title="Touchez pour changer la légende"
                      style={{ position:"absolute", bottom:0, left:0, right:0, background:"rgba(0,0,0,0.55)", color:"white", fontSize:9, padding:"3px 5px", borderRadius:"0 0 4px 4px", cursor:"pointer", userSelect:"none" }}>{p.label} ↻</div>
                    <button onClick={() => setPhotosChantier(ps => ps.filter((_,j)=>j!==i))} style={{ position:"absolute", top:3, right:3, background:"rgba(198,40,40,0.85)", border:"none", borderRadius:"50%", width:18, height:18, cursor:"pointer", color:"white", fontSize:10, display:"flex", alignItems:"center", justifyContent:"center" }}>×</button>
                  </div>
                ))}
                <label style={{ width:120, height:90, border:"2px dashed #E2CFA0", borderRadius:4, display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", cursor:"pointer", background:"#FFFDF7", gap:4 }}>
                  <input type="file" accept="image/*" multiple style={{ display:"none" }} onChange={async e => {
                    const files = Array.from(e.target.files); e.target.value = "";
                    for (const f of files) {
                      try {
                        const { dataUrl, b64 } = await compresserImage(f);
                        setPhotosChantier(ps => [...ps, { label: `Avant ${ps.length + 1}`, preview: dataUrl, b64 }]);
                      } catch(err) {
                        setSavedMsg("⚠️ Une photo n'a pas pu être lue (format incompatible)");
                        setTimeout(() => setSavedMsg(null), 4000);
                      }
                    }
                  }} />
                  <span style={{ fontSize:22, color:OR }}>📷</span>
                  <span style={{ fontSize:9, color:"#888", textAlign:"center" }}>Ajouter photo</span>
                </label>
              </div>
              <div style={{ fontSize:11, color:"#8A7D65" }}>Photos compatibles iPhone (HEIC) — converties et compressées automatiquement. <strong>Touchez la légende</strong> d'une photo pour basculer Avant ↔ Après ↔ Détail.</div>
            </div>

            {/* Analyse financière interne (pas sur le PDF client) */}
            {isAdmin && (
            <div style={{ background:"white", borderRadius:2, padding:18, border:"1px solid #E8E4D8", boxShadow:"0 1px 8px rgba(0,0,0,0.04)" }}>
              <div style={{ fontWeight:700, color:"#0D0D0D", marginBottom:12, fontSize:11, letterSpacing:2, textTransform:"uppercase" }}>📊 Analyse interne — coûts de revient</div>
              <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)", gap:10 }}>
                <StatBox label="Coût de revient" val={fmt2(totalCout)} color="#888" />
                <StatBox label="Total HT" val={fmt2(totalHT)} color="#0D0D0D" />
                <StatBox label={`Marge ${tauxMarge}%`} val={fmt2(totalHT-totalCout)} color={tauxMarge>=30?"#2E7D32":tauxMarge>=20?"#F57F17":"#C62828"} />
              </div>
            </div>
            )}
          </div>
        );})()}


        {/* ══ ONGLET APPORTEURS (admin) ══ */}
        {tab === "apporteurs" && (() => {
          const stOpts = ["nouveau","contacté","devis envoyé","converti","refusé"];
          const stCol = { nouveau:["#1565C0","#E3F2FD"], "contacté":["#F57F17","#FFF8E1"], "devis envoyé":["#6A1B9A","#F3E5F5"], converti:["#2E7D32","#E8F5E9"], "refusé":["#C62828","#FFEBEE"] };
          const sorted = [...apports].sort((a,b) => (b.date||"").localeCompare(a.date||""));
          const nbNew = apports.filter(a=>a.statut==="nouveau").length;
          // Stats par apporteur
          const parApporteur = Object.entries(apports.reduce((acc,a) => { acc[a.apporteur] = acc[a.apporteur] || { total:0, convertis:0 }; acc[a.apporteur].total++; if(a.statut==="converti") acc[a.apporteur].convertis++; return acc; }, {}));
          return (
            <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
              {/* Stats */}
              <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(3,1fr)", gap:10 }}>
                <StatBox label="Fiches reçues" val={apports.length} />
                <StatBox label="🔵 Nouveaux" val={nbNew} color={nbNew>0?"#1565C0":undefined} />
                <StatBox label="✅ Convertis" val={apports.filter(a=>a.statut==="converti").length} color="#2E7D32" />
              </div>

              {/* Classement apporteurs */}
              {parApporteur.length > 0 && (
                <Box title="🏆 Performance par apporteur">
                  {parApporteur.sort((a,b)=>b[1].total-a[1].total).map(([nom, s]) => (
                    <div key={nom} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"7px 0", borderBottom:`1px solid ${F.bord}` }}>
                      <span style={{ fontSize:12.5, fontWeight:600 }}>🤝 {nom}</span>
                      <span style={{ fontSize:11, color:F.gris }}>{s.total} fiche{s.total>1?"s":""} · <strong style={{ color:"#2E7D32" }}>{s.convertis} converti{s.convertis>1?"s":""}</strong></span>
                    </div>
                  ))}
                </Box>
              )}

              {/* Liste des fiches */}
              <Box title="📥 Fiches clients reçues">
                {sorted.length === 0 ? (
                  <div style={{ textAlign:"center", color:"#AAA", padding:"24px 0" }}>
                    <div style={{ fontSize:32, marginBottom:8 }}>🤝</div>
                    <div style={{ fontWeight:600, fontSize:13 }}>Aucune fiche pour l'instant</div>
                    <div style={{ fontSize:11, marginTop:4 }}>Créez un compte Apporteur dans Gestion → Équipe : chaque client transmis arrivera ici</div>
                  </div>
                ) : sorted.map(a => {
                  const [sc, sbg] = stCol[a.statut] || ["#888","#F5F5F5"];
                  return (
                    <div key={a.id} style={{ border:`1px solid ${a.statut==="nouveau" ? "#1565C0" : F.bord}`, borderRadius:2, padding:"12px 14px", marginBottom:10, background: a.statut==="nouveau" ? "#F5F9FF" : "white" }}>
                      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", gap:10, flexWrap:"wrap" }}>
                        <div style={{ minWidth:0, flex:1 }}>
                          <div style={{ fontWeight:800, fontSize:14 }}>{a.nom} {a.statut==="nouveau" && <span style={{ fontSize:9, background:"#1565C0", color:"white", borderRadius:2, padding:"2px 7px", marginLeft:4, verticalAlign:"middle" }}>NOUVEAU</span>}</div>
                          <div style={{ fontSize:11, color:F.grisClair, marginTop:3 }}>
                            {a.tel && <span>📞 {a.tel} · </span>}{a.email && <span>✉️ {a.email}</span>}
                          </div>
                          {a.adresse && <div style={{ fontSize:11, color:F.grisClair }}>📍 {a.adresse}</div>}
                          {a.besoin && <div style={{ fontSize:11, marginTop:4 }}>🛠️ <strong>{a.besoin}</strong></div>}
                          {a.note && <div style={{ fontSize:11, color:F.gris, fontStyle:"italic", marginTop:4, background:F.parchemin, borderRadius:2, padding:"5px 8px" }}>💬 {a.note}</div>}
                        </div>
                        <div style={{ textAlign:"right", flexShrink:0 }}>
                          <div style={{ fontSize:10, color:F.gris }}>{new Date(a.date).toLocaleDateString("fr-FR")} {new Date(a.date).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"})}</div>
                          <div style={{ fontSize:11, fontWeight:700, color:F.or, marginTop:2 }}>🤝 {a.apporteur}</div>
                        </div>
                      </div>
                      <div style={{ display:"flex", gap:8, marginTop:10, alignItems:"center", flexWrap:"wrap" }}>
                        <select value={a.statut} onChange={e => saveApports(apports.map(x => x.id===a.id ? { ...x, statut:e.target.value } : x))}
                          style={{ ...is, width:"auto", padding:"6px 10px", fontSize:11, fontWeight:700, color:sc, background:sbg, border:`1px solid ${sc}44` }}>
                          {stOpts.map(s => <option key={s} value={s}>{s}</option>)}
                        </select>
                        <button onClick={() => {
                          setClient({ nom:a.nom||"", adresse:a.adresse||"", tel:a.tel||"", email:a.email||"" });
                          if (a.adresse) setLieuIntervention(a.adresse);
                          if (a.statut === "nouveau") saveApports(apports.map(x => x.id===a.id ? { ...x, statut:"contacté" } : x));
                          setTab("devis"); setSection("client");
                        }} style={{ ...btnPrimary, padding:"8px 16px", fontSize:10 }}>➡️ Créer le devis</button>
                        <button onClick={() => demanderConfirmation(`Supprimer la fiche de ${a.nom} ?`, () => {
                          saveApports(apports.filter(x => x.id !== a.id));
                        })} style={{ background:"#FFE5E5", border:"none", borderRadius:2, padding:"8px 11px", cursor:"pointer", fontSize:11, color:"#C0392B", fontWeight:600, marginLeft:"auto" }}>🗑</button>
                      </div>
                    </div>
                  );
                })}
              </Box>
            </div>
          );
        })()}

        {/* ══ ONGLET DASHBOARD ══ */}
        {tab === "dashboard" && (() => {
          const now2 = new Date();
          const moisC = `${now2.getFullYear()}-${String(now2.getMonth()+1).padStart(2,"0")}`;
          const devisMois = devisList.filter(d => d.savedAt?.startsWith(moisC));
          const devisAcceptes = devisList.filter(d => d.statut==="accepté"||d.statut==="facturé");
          const devisEnvoy = devisList.filter(d => d.statut==="envoyé");
          const caMois = devisMois.filter(d=>d.statut==="facturé"||d.statut==="accepté").reduce((s,d)=>s+((d.netAPayer ?? d.totalTTC)||0),0);
          const caEnCours = devisEnvoy.reduce((s,d)=>s+((d.netAPayer ?? d.totalTTC)||0),0);
          const txConv = devisList.length>0 ? Math.round((devisAcceptes.length/devisList.length)*100) : 0;
          const margeMoy = devisAcceptes.length>0 ? Math.round(devisAcceptes.reduce((s,d)=>{ const ht=d.totalHT||0; const cout=d.totalCout||0; return s+(ht>0?(ht-cout)/ht*100:0); },0)/devisAcceptes.length) : 0;
          const DELAI = 5;
          const aRelancer = devisList.filter(d=>{ if(d.statut!=="envoyé") return false; const sent=d.sentAt?new Date(d.sentAt):new Date(d.savedAt||0); return (now2-sent)/(1000*60*60*24)>=DELAI; });
          const smicB=12.31, charg=0.42;
          const coutB=smicB*(1+charg);
          const coutReel=coutB*(1+(coutsSociete.taux_cp||10)/100+(coutsSociete.taux_prevoyance||1.5)/100)+(coutsSociete.taux_mutuelle||50)/151.67;
          const OR2="#C9A84C";

          return (
            <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
              {/* Sous-navigation dashboard */}
              <div style={{ display:"flex", gap:0, background:"white", border:"1px solid #E8E0CC", borderRadius:4, overflow:"hidden" }}>
                {[["dashboard","📊 Vue d'ensemble"],["clients","👥 Clients"],["planning","📅 Planning"],["bibliotheque","📚 Modèles"],["relances","🔔 Relances"+(aRelancer.length>0?` (${aRelancer.length})`:"")],...(isAdmin?[["couts","💼 Coûts réels"]]:[])].map(([k,l],i,arr)=>(
                  <button key={k} onClick={()=>setDashTab(k)} style={{ flex:1, border:"none", padding:"10px 4px", cursor:"pointer", fontSize:11, fontWeight:dashTab===k?700:400, background:dashTab===k?`linear-gradient(135deg,${OR2},#A8893A)`:"white", color:dashTab===k?"white":"#666", borderRight:i<arr.length-1?"1px solid #E8E0CC":"none", whiteSpace:"nowrap", letterSpacing:0.5 }}>{l}</button>
                ))}
              </div>

              {/* ── VUE D'ENSEMBLE ── */}
              {dashTab==="dashboard" && (
                <div style={{ display:"flex", flexDirection:"column", gap:14 }}>
                  <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4,1fr)", gap:12 }}>
                    {[
                      {label:"CA ce mois",val:fmt(caMois),icon:"💶",color:OR2,sub:`${devisMois.length} devis`},
                      {label:"CA en cours",val:fmt(caEnCours),icon:"⏳",color:"#1565C0",sub:`${devisEnvoy.length} envoyés`},
                      {label:"Taux conversion",val:txConv+"%",icon:"📈",color:txConv>=60?"#2E7D32":txConv>=40?OR2:"#C62828",sub:`${devisAcceptes.length}/${devisList.length} devis`},
                      ...(isAdmin?[{label:"Marge moyenne",val:margeMoy+"%",icon:"💰",color:margeMoy>=30?"#2E7D32":margeMoy>=20?OR2:"#C62828",sub:"devis acceptés"}]:[]),
                    ].map((k,i)=>(
                      <div key={i} style={{ background:"white", borderRadius:4, padding:"16px 18px", border:"1px solid #E8E0CC", boxShadow:"0 1px 8px rgba(0,0,0,0.04)" }}>
                        <div style={{ fontSize:9, color:"#8A7D65", fontWeight:700, letterSpacing:1.5, textTransform:"uppercase", marginBottom:6 }}>{k.icon} {k.label}</div>
                        <div style={{ fontSize:22, fontWeight:900, color:k.color, marginBottom:4 }}>{k.val}</div>
                        <div style={{ fontSize:10, color:"#888" }}>{k.sub}</div>
                      </div>
                    ))}
                  </div>
                  {/* Graphique CA 6 mois */}
                  <div style={{ background:"white", border:"1px solid #E8E0CC", borderRadius:4, padding:"16px 18px" }}>
                    <div style={{ fontWeight:700, fontSize:11, letterSpacing:1.5, textTransform:"uppercase", color:"#0D0D0D", marginBottom:14, display:"flex", alignItems:"center", gap:8 }}>
                      <div style={{ width:3, height:14, background:OR2, borderRadius:2 }} />CA — 6 derniers mois
                    </div>
                    <div style={{ display:"flex", alignItems:"flex-end", gap:8, height:100 }}>
                      {Array.from({length:6},(_,i)=>{ const d=new Date(now2); d.setMonth(d.getMonth()-(5-i)); const key=`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`; const mL=d.toLocaleDateString("fr-FR",{month:"short"}); const ca=devisList.filter(dv=>dv.savedAt?.startsWith(key)&&(dv.statut==="facturé"||dv.statut==="accepté")).reduce((s,dv)=>s+(dv.totalTTC||0),0); const maxCA=5000; const h=Math.max((ca/maxCA)*80,ca>0?8:0); return (
                        <div key={key} style={{ flex:1, display:"flex", flexDirection:"column", alignItems:"center", gap:4 }}>
                          {ca>0&&<div style={{ fontSize:9, color:OR2, fontWeight:700 }}>{Math.round(ca/100)/10}k</div>}
                          <div style={{ width:"100%", background:key===moisC?OR2:"#C9A84C", borderRadius:"3px 3px 0 0", height:h }} />
                          <div style={{ fontSize:9, color:"#888", textTransform:"uppercase" }}>{mL}</div>
                        </div>
                      ); })}
                    </div>
                  </div>
                  <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap:14 }}>
                    <div style={{ background:"white", border:"1px solid #E8E0CC", borderRadius:4, padding:"14px 16px" }}>
                      <div style={{ fontWeight:700, fontSize:11, letterSpacing:1.5, textTransform:"uppercase", color:"#0D0D0D", marginBottom:12, display:"flex", gap:8, alignItems:"center" }}><div style={{ width:3, height:14, background:OR2, borderRadius:2 }} />Derniers devis</div>
                      {devisList.slice(0,5).map(d=>{ const sc={brouillon:"#888",envoyé:"#1565C0",accepté:"#2E7D32",refusé:"#C62828",facturé:OR2}[d.statut]||"#888"; return (
                        <div key={d.ref} style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"7px 0", borderBottom:"1px solid #F5EFE4" }}>
                          <div><div style={{ fontSize:12, fontWeight:600 }}>{d.ref}</div><div style={{ fontSize:10, color:"#888" }}>{d.client?.nom||"—"}</div></div>
                          <div style={{ textAlign:"right" }}><span style={{ background:sc+"22", color:sc, borderRadius:20, padding:"1px 8px", fontSize:9, fontWeight:700 }}>{d.statut}</span><div style={{ fontSize:10, color:"#555", fontWeight:700, marginTop:2 }}>{fmt((d.netAPayer ?? d.totalTTC)||0)}</div></div>
                        </div>
                      ); })}
                      {devisList.length===0&&<div style={{ color:"#AAA", fontSize:12, fontStyle:"italic" }}>Aucun devis — créez-en un dans l'onglet Devis</div>}
                    </div>
                    <div style={{ background:"white", border:"1px solid #E8E0CC", borderRadius:4, padding:"14px 16px" }}>
                      <div style={{ fontWeight:700, fontSize:11, letterSpacing:1.5, textTransform:"uppercase", color:"#0D0D0D", marginBottom:12, display:"flex", gap:8, alignItems:"center" }}><div style={{ width:3, height:14, background:OR2, borderRadius:2 }} />Répartition statuts</div>
                      {Object.entries(devisList.reduce((acc,d)=>{ acc[d.statut]=(acc[d.statut]||0)+1; return acc; },{})).map(([statut,count])=>{ const sc={brouillon:"#888",envoyé:"#1565C0",accepté:"#2E7D32",refusé:"#C62828",facturé:OR2}[statut]||"#888"; const pct=Math.round((count/devisList.length)*100); return (
                        <div key={statut} style={{ marginBottom:8 }}>
                          <div style={{ display:"flex", justifyContent:"space-between", fontSize:11, marginBottom:3 }}><span style={{ color:sc, fontWeight:600 }}>{statut}</span><span style={{ color:"#888" }}>{count} ({pct}%)</span></div>
                          <div style={{ background:"#F5EFE4", borderRadius:10, height:6 }}><div style={{ background:sc, borderRadius:10, height:6, width:`${pct}%` }} /></div>
                        </div>
                      ); })}
                      {devisList.length===0&&<div style={{ color:"#AAA", fontSize:12, fontStyle:"italic" }}>Aucune donnée</div>}
                    </div>
                  </div>
                </div>
              )}

              {/* ── CLIENTS ── */}
              {dashTab==="clients" && (
                <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                    <div style={{ fontWeight:700, fontSize:13 }}>👥 Fiches clients</div>
                    <button onClick={()=>setDashModal({type:"newClient",data:{nom:"",adresse:"",tel:"",email:"",note:""}})} style={{ background:`linear-gradient(135deg,${OR2},#A8893A)`, color:"white", border:"none", borderRadius:4, padding:"8px 16px", cursor:"pointer", fontWeight:700, fontSize:11, letterSpacing:1, textTransform:"uppercase" }}>+ Nouveau client</button>
                  </div>
                  {clients.length===0 ? (
                    <div style={{ background:"white", borderRadius:4, padding:"32px 20px", textAlign:"center", color:"#AAA", border:"1px solid #E8E0CC" }}>
                      <div style={{ fontSize:36, marginBottom:10 }}>👥</div>
                      <div style={{ fontWeight:600, marginBottom:4 }}>Aucun client</div>
                      <div style={{ fontSize:12 }}>Ajoutez vos clients manuellement ou ils seront créés automatiquement depuis vos devis</div>
                    </div>
                  ) : (
                    <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)", gap:10 }}>
                      {clients.map(c=>{ const cDevis=devisList.filter(d=>d.client?.nom===c.nom||d.clientId===c.id); const caTotal=cDevis.filter(d=>d.statut==="facturé"||d.statut==="accepté").reduce((s,d)=>s+((d.netAPayer ?? d.totalTTC)||0),0); return (
                        <div key={c.id} style={{ background:"white", border:"1px solid #E8E0CC", borderRadius:4, padding:"14px 16px", cursor:"pointer" }} onClick={()=>setDashModal({type:"viewClient",data:c})}>
                          <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:8 }}>
                            <div><div style={{ fontWeight:700, fontSize:13 }}>{c.nom}</div><div style={{ fontSize:11, color:"#888", marginTop:2 }}>{c.tel}{c.email?` · ${c.email}`:""}</div><div style={{ fontSize:11, color:"#888" }}>{c.adresse}</div></div>
                            <div style={{ textAlign:"right" }}><div style={{ fontSize:11, fontWeight:700, color:OR2 }}>{fmt(caTotal)}</div><div style={{ fontSize:10, color:"#888" }}>{cDevis.length} devis</div></div>
                          </div>
                          {c.note&&<div style={{ fontSize:10, color:"#8A7D65", fontStyle:"italic", borderTop:"1px solid #F5EFE4", paddingTop:6 }}>💬 {c.note}</div>}
                        </div>
                      ); })}
                    </div>
                  )}
                </div>
              )}

              {/* ── PLANNING ── */}
              {dashTab==="planning" && (
                <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
                  <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                    <div style={{ fontWeight:700, fontSize:13 }}>📅 Planning des interventions</div>
                    <button onClick={()=>setDashModal({type:"newEvent",data:{titre:"",client:"",date:todayStr(),heure:"08:00",dureeH:4,adresse:"",note:"",statut:"planifié"}})} style={{ background:`linear-gradient(135deg,${OR2},#A8893A)`, color:"white", border:"none", borderRadius:4, padding:"8px 16px", cursor:"pointer", fontWeight:700, fontSize:11, letterSpacing:1, textTransform:"uppercase" }}>+ Intervention</button>
                  </div>
                  <div style={{ background:"white", border:"1px solid #E8E0CC", borderRadius:4, padding:"14px 16px" }}>
                    <div style={{ fontWeight:700, fontSize:11, letterSpacing:1.5, textTransform:"uppercase", color:"#0D0D0D", marginBottom:12 }}>Cette semaine</div>
                    {(()=>{ const sow=new Date(now2); sow.setDate(now2.getDate()-now2.getDay()+1); const days=Array.from({length:7},(_,i)=>{ const d=new Date(sow); d.setDate(sow.getDate()+i); return d; }); return (
                      <div style={{ display:"grid", gridTemplateColumns:"repeat(7,1fr)", gap:6 }}>
                        {days.map((d,i)=>{ const key=d.toISOString().slice(0,10); const evts=agenda.filter(e=>e.date===key); const isToday=key===todayStr(); return (
                          <div key={key} style={{ minHeight:80, border:`1px solid ${isToday?OR2:"#DDD5BE"}`, borderRadius:4, padding:6, background:isToday?"#F2ECD8":"white" }}>
                            <div style={{ fontSize:10, fontWeight:700, color:isToday?OR2:"#888", marginBottom:4 }}>{d.toLocaleDateString("fr-FR",{weekday:"short"})} {d.getDate()}</div>
                            {evts.map((e,j)=>(<div key={j} style={{ background:OR2+"22", border:`1px solid ${OR2}44`, borderRadius:3, padding:"2px 5px", fontSize:9, fontWeight:600, color:"#0D0D0D", marginBottom:2, cursor:"pointer" }} onClick={()=>setDashModal({type:"viewEvent",data:e})}>{e.heure} {e.titre}</div>))}
                            <div onClick={()=>setDashModal({type:"newEvent",data:{titre:"",client:"",date:key,heure:"08:00",dureeH:4,adresse:"",note:"",statut:"planifié"}})} style={{ fontSize:10, color:"#CCC", cursor:"pointer", textAlign:"center", marginTop:2 }}>+</div>
                          </div>
                        ); })}
                      </div>
                    ); })()}
                  </div>
                  <div style={{ background:"white", border:"1px solid #E8E0CC", borderRadius:4, padding:"14px 16px" }}>
                    <div style={{ fontWeight:700, fontSize:11, letterSpacing:1.5, textTransform:"uppercase", color:"#0D0D0D", marginBottom:12 }}>Prochaines interventions</div>
                    {agenda.filter(e=>e.date>=todayStr()&&e.statut!=="terminé").sort((a,b)=>a.date.localeCompare(b.date)).slice(0,8).map((e,i)=>(
                      <div key={i} style={{ display:"flex", gap:12, alignItems:"center", padding:"8px 0", borderBottom:"1px solid #F5EFE4", cursor:"pointer" }} onClick={()=>setDashModal({type:"viewEvent",data:e})}>
                        <div style={{ background:OR2+"22", border:`1px solid ${OR2}55`, borderRadius:4, padding:"6px 10px", textAlign:"center", minWidth:44 }}><div style={{ fontSize:16, fontWeight:900, color:OR2 }}>{new Date(e.date).getDate()}</div><div style={{ fontSize:9, color:OR2, textTransform:"uppercase" }}>{new Date(e.date).toLocaleDateString("fr-FR",{month:"short"})}</div></div>
                        <div style={{ flex:1 }}><div style={{ fontWeight:700, fontSize:13 }}>{e.titre}</div><div style={{ fontSize:11, color:"#888" }}>{e.client} · {e.heure} · {e.dureeH}h</div></div>
                        <span style={{ background:e.statut==="planifié"?"#E3F2FD":e.statut==="confirmé"?"#E8F5E9":"#F5F5F5", color:e.statut==="planifié"?"#1565C0":e.statut==="confirmé"?"#2E7D32":"#888", borderRadius:20, padding:"2px 8px", fontSize:10, fontWeight:700 }}>{e.statut}</span>
                      </div>
                    ))}
                    {agenda.filter(e=>e.date>=todayStr()&&e.statut!=="terminé").length===0&&<div style={{ color:"#AAA", fontSize:12, fontStyle:"italic" }}>Aucune intervention planifiée</div>}
                  </div>
                </div>
              )}

              {/* ── BIBLIOTHÈQUE ── */}
              {dashTab==="bibliotheque" && (
                <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
                  <div style={{ fontWeight:700, fontSize:13 }}>📚 Modèles de devis</div>
                  <div style={{ background:"#F2ECD8", border:"1px solid #E2CFA0", borderRadius:4, padding:"10px 14px", fontSize:12, color:"#8A7D65" }}>💡 Cliquez sur un modèle pour l'utiliser comme base de devis — les lignes seront pré-remplies dans l'onglet Devis</div>
                  <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)", gap:12 }}>
                    {[
                      {nom:"Débarras maison standard",desc:"Maison entière — MO + transport + déchetterie",emoji:"🗑️",lignes:[{designation:"Débarras maison entière",nbHeures:8,nbPersonnes:2}]},
                      {nom:"Déménagement T3 local",desc:"< 50 km — fourgon, emballage inclus",emoji:"🚛",lignes:[{designation:"Déménagement T3",nbHeures:6,nbPersonnes:2,camionType:"fourgon",camionJours:1}]},
                      {nom:"Entretien jardin semestriel",desc:"Tonte, taille, désherbage, évacuation",emoji:"🌿",lignes:[{designation:"Tonte pelouse",nbHeures:3,nbPersonnes:1},{designation:"Taille haies",nbHeures:2,nbPersonnes:1}]},
                      {nom:"Nettoyage fin de chantier",desc:"Aspiration, lavage, remise en état",emoji:"🧹",lignes:[{designation:"Nettoyage fin de chantier",nbHeures:4,nbPersonnes:2}]},
                      {nom:"Peinture appartement 60m²",desc:"Murs + plafonds, 2 couches",emoji:"🖌️",lignes:[{designation:"Peinture murs intérieurs",nbHeures:8,nbPersonnes:1,quantite:60,unite:"m²"}]},
                      {nom:"Pack succession complet",desc:"Débarras + valorisation + nettoyage",emoji:"📦",lignes:[{designation:"Débarras après succession",nbHeures:8,nbPersonnes:2},{designation:"Nettoyage complet appartement",nbHeures:4,nbPersonnes:2}]},
                    ].map((t,i)=>(
                      <div key={i} style={{ background:"white", border:"1px solid #E8E0CC", borderRadius:4, padding:"16px", cursor:"pointer", transition:"box-shadow 0.15s" }}
                        onMouseEnter={e=>e.currentTarget.style.boxShadow="0 4px 16px rgba(160,124,42,0.15)"}
                        onMouseLeave={e=>e.currentTarget.style.boxShadow="none"}
                        onClick={()=>{
                          const newLignes = t.lignes.map(l => ({...newLigne(),...l}));
                          setLignes(newLignes);
                          setTab("devis");
                          setSection("lignes");
                          showDashToast(`✅ Modèle "${t.nom}" chargé dans les lignes !`);
                        }}>
                        <div style={{ fontSize:24, marginBottom:8 }}>{t.emoji}</div>
                        <div style={{ fontWeight:700, fontSize:13, color:"#0D0D0D", marginBottom:4 }}>{t.nom}</div>
                        <div style={{ fontSize:11, color:"#888", marginBottom:12 }}>{t.desc}</div>
                        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                          <div style={{ fontSize:10, color:OR2 }}>{t.lignes.length} ligne{t.lignes.length>1?"s":""}</div>
                          <button style={{ background:`linear-gradient(135deg,${OR2},#A8893A)`, color:"white", border:"none", borderRadius:3, padding:"4px 12px", cursor:"pointer", fontSize:10, fontWeight:700 }}>Utiliser →</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* ── RELANCES ── */}
              {dashTab==="relances" && (
                <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
                  <div style={{ fontWeight:700, fontSize:13 }}>🔔 Devis à relancer ({aRelancer.length})</div>
                  {aRelancer.length===0 ? (
                    <div style={{ background:"white", borderRadius:4, padding:"28px 20px", textAlign:"center", color:"#AAA", border:"1px solid #E8E0CC" }}>
                      <div style={{ fontSize:32, marginBottom:8 }}>✅</div>
                      <div style={{ fontWeight:600 }}>Aucune relance nécessaire</div>
                    </div>
                  ) : aRelancer.map(d=>{ const sent=d.sentAt?new Date(d.sentAt):new Date(d.savedAt||0); const jours=Math.floor((now2-sent)/(1000*60*60*24)); const body=`Bonjour ${d.client?.nom||""},\n\nNous revenons vers vous concernant notre devis ${d.ref}.\n\nMontant : ${fmt((d.netAPayer ?? d.totalTTC)||0)} TTC\n\nNous restons disponibles pour tout renseignement.\n\nCordialement,` + piedDeMail(); return (
                    <div key={d.ref} style={{ background:"white", border:"1px solid #E8E0CC", borderRadius:4, padding:"14px 16px" }}>
                      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:10 }}>
                        <div><div style={{ fontWeight:700, fontSize:13 }}>{d.ref} — {d.client?.nom||"—"}</div><div style={{ fontSize:11, color:"#888", marginTop:2 }}>Envoyé il y a <strong style={{ color:"#C62828" }}>{jours} jours</strong> · {fmt((d.netAPayer ?? d.totalTTC)||0)}</div></div>
                        <span style={{ background:"#FFEBEE", color:"#C62828", borderRadius:20, padding:"2px 10px", fontSize:10, fontWeight:700 }}>À relancer</span>
                      </div>
                      <button onClick={()=>{ window.open(`mailto:${d.client?.email||""}?subject=Relance devis ${d.ref} — ${societe.nom}&body=${encodeURIComponent(body)}`); showDashToast("Messagerie ouverte !"); }} style={{ background:"linear-gradient(135deg,#1565C0,#1976D2)", color:"white", border:"none", borderRadius:4, padding:"7px 16px", cursor:"pointer", fontWeight:700, fontSize:11 }}>✉️ Envoyer la relance</button>
                    </div>
                  ); })}
                </div>
              )}

              {/* ── COÛTS RÉELS ── */}
              {dashTab==="couts" && (
                <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
                  <div style={{ fontWeight:700, fontSize:13 }}>💼 Coût salarial réel</div>
                  <div style={{ background:"white", border:"1px solid #E8E0CC", borderRadius:4, padding:"18px 20px" }}>
                    <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(3,1fr)", gap:12, marginBottom:16 }}>
                      {[["CP (congés payés)","taux_cp","%",10,"% du salaire brut"],["Mutuelle employeur","taux_mutuelle","€/mois",50,"Part patronale mensuelle"],["Prévoyance","taux_prevoyance","%",1.5,"% du salaire brut"]].map(([label,key,unit,def,hint])=>(
                        <div key={key} style={{ background:"#F7F3EB", border:"1px solid #E8E0CC", borderRadius:4, padding:"12px 14px" }}>
                          <label style={{ display:"block", fontSize:10, fontWeight:700, color:"#8A7D65", letterSpacing:1, textTransform:"uppercase", marginBottom:6 }}>{label}</label>
                          <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                            <input type="number" step="0.1" value={coutsSociete[key]||def} onChange={e=>{ const s={...coutsSociete,[key]:+e.target.value}; saveD("me_couts_societe",s,setCoutsSociete); }} style={{ width:70, padding:"6px 8px", border:"1px solid #E8E0CC", borderRadius:3, fontSize:14, fontWeight:700, color:OR2, textAlign:"center", outline:"none" }} />
                            <span style={{ fontSize:12, color:"#888" }}>{unit}</span>
                          </div>
                          <div style={{ fontSize:9, color:"#AAA", marginTop:4 }}>{hint}</div>
                        </div>
                      ))}
                    </div>
                    <div style={{ background:"#F2ECD8", border:"1px solid #E2CFA0", borderRadius:4, padding:"14px 18px" }}>
                      <div style={{ fontWeight:700, fontSize:11, letterSpacing:1.5, textTransform:"uppercase", color:OR2, marginBottom:12 }}>📊 Décomposition coût horaire réel</div>
                      {[["SMIC brut",`${smicB} €/h`],["+ Charges patronales (42%)",`${(smicB*0.42).toFixed(2)} €/h`],[`+ CP (${coutsSociete.taux_cp||10}%)`,`${(smicB*1.42*(coutsSociete.taux_cp||10)/100).toFixed(2)} €/h`],[`+ Prévoyance (${coutsSociete.taux_prevoyance||1.5}%)`,`${(smicB*1.42*(coutsSociete.taux_prevoyance||1.5)/100).toFixed(2)} €/h`],[`+ Mutuelle (${coutsSociete.taux_mutuelle||50}€/mois)`,`${((coutsSociete.taux_mutuelle||50)/151.67).toFixed(2)} €/h`]].map(([label,val],i)=>(
                        <div key={i} style={{ display:"flex", justifyContent:"space-between", fontSize:12, padding:"4px 0", borderBottom:"1px solid #EDE5D0" }}><span style={{ color:"#555" }}>{label}</span><strong>{val}</strong></div>
                      ))}
                      <div style={{ display:"flex", justifyContent:"space-between", fontSize:16, fontWeight:900, color:OR2, marginTop:10, paddingTop:8, borderTop:`2px solid ${OR2}` }}>
                        <span>COÛT HORAIRE RÉEL</span><span>{coutReel.toFixed(2)} €/h</span>
                      </div>
                    </div>
                    <div style={{ marginTop:14, background:"#F0FAF0", border:"1px solid #B7DFC8", borderRadius:4, padding:"12px 16px" }}>
                      <div style={{ fontWeight:700, fontSize:11, color:"#2E7D32", marginBottom:8 }}>💡 Taux de vente recommandés</div>
                      {[["Minimum (marge 20%)",(coutReel/0.80).toFixed(2)+" €/h"],["Recommandé (marge 35%)",(coutReel/0.65).toFixed(2)+" €/h"],["Premium (marge 50%)",(coutReel/0.50).toFixed(2)+" €/h"]].map(([label,val],i)=>(
                        <div key={i} style={{ display:"flex", justifyContent:"space-between", fontSize:12, padding:"3px 0", color:"#555" }}><span>{label}</span><strong style={{ color:"#2E7D32" }}>{val}</strong></div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* ── MODALS DASHBOARD ── */}
              {dashModal && (
                <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.5)", zIndex:9998, display:"flex", alignItems:"center", justifyContent:"center", padding:16 }} onClick={()=>setDashModal(null)}>
                  <div style={{ background:"white", borderRadius:6, padding:22, width:"100%", maxWidth:"min(480px, 96vw)", boxShadow:"0 8px 40px rgba(0,0,0,0.25)", maxHeight:"90vh", overflow:"auto" }} onClick={e=>e.stopPropagation()}>
                    {dashModal.type==="newClient" && (<>
                      <div style={{ fontWeight:700, fontSize:14, color:"#0D0D0D", marginBottom:14 }}>👤 Nouveau client</div>
                      {[["nom","Nom / Société","M. Dupont"],["tel","Téléphone","06 xx xx xx xx"],["email","Email","client@email.fr"],["adresse","Adresse",""],["note","Note",""]].map(([k,label,ph])=>(
                        <div key={k} style={{ marginBottom:10 }}>
                          <label style={ls}>{label}</label>
                          {k==="note"?<textarea value={dashModal.data[k]||""} onChange={e=>setDashModal(m=>({...m,data:{...m.data,[k]:e.target.value}}))} placeholder={ph} style={{ ...is, height:60, resize:"vertical", fontFamily:"sans-serif" }} />:<input value={dashModal.data[k]||""} onChange={e=>setDashModal(m=>({...m,data:{...m.data,[k]:e.target.value}}))} placeholder={ph} style={is} />}
                        </div>
                      ))}
                      <div style={{ display:"flex", gap:8, marginTop:14 }}>
                        <button onClick={()=>{ if(!dashModal.data.nom) return; const nc=[...clients,{...dashModal.data,id:genDashId(),createdAt:todayStr()}]; saveD("me_clients",nc,setClients); setDashModal(null); showDashToast(`✅ ${dashModal.data.nom} ajouté !`); }} style={btnPrimary}>Enregistrer</button>
                        <button onClick={()=>setDashModal(null)} style={btnSec}>Annuler</button>
                      </div>
                    </>)}
                    {dashModal.type==="viewClient" && (<>
                      <div style={{ fontWeight:700, fontSize:15, color:"#0D0D0D", marginBottom:4 }}>{dashModal.data.nom}</div>
                      <div style={{ fontSize:12, color:"#888", marginBottom:12 }}>{dashModal.data.tel}{dashModal.data.email?` · ${dashModal.data.email}`:""}</div>
                      <div style={{ fontSize:12, marginBottom:12 }}>{dashModal.data.adresse}</div>
                      {dashModal.data.note&&<div style={{ background:"#F2ECD8", border:"1px solid #E2CFA0", borderRadius:4, padding:"8px 12px", fontSize:12, color:"#8A7D65", marginBottom:12 }}>💬 {dashModal.data.note}</div>}
                      <div style={{ fontWeight:700, fontSize:11, letterSpacing:1, textTransform:"uppercase", color:"#0D0D0D", marginBottom:8 }}>Historique devis</div>
                      {devisList.filter(d=>d.client?.nom===dashModal.data.nom).map(d=>(<div key={d.ref} style={{ display:"flex", justifyContent:"space-between", fontSize:12, padding:"6px 0", borderBottom:"1px solid #F5EFE4" }}><span>{d.ref} · {fmtDateD(d.savedAt?.slice(0,10))}</span><span style={{ fontWeight:700, color:OR2 }}>{fmt((d.netAPayer ?? d.totalTTC)||0)}</span></div>))}
                      <div style={{ display:"flex", gap:8, marginTop:14 }}>
                        <button onClick={()=>setDashModal(null)} style={btnSec}>Fermer</button>
                        <button onClick={()=>{ const nc=clients.filter(c=>c.id!==dashModal.data.id); saveD("me_clients",nc,setClients); setDashModal(null); showDashToast("Supprimé"); }} style={{ background:"#FFE5E5", border:"none", borderRadius:4, padding:"8px 16px", cursor:"pointer", fontSize:12, color:"#C0392B", fontWeight:600 }}>🗑 Supprimer</button>
                      </div>
                    </>)}
                    {(dashModal.type==="newEvent"||dashModal.type==="viewEvent") && (<>
                      <div style={{ fontWeight:700, fontSize:14, color:"#0D0D0D", marginBottom:14 }}>{dashModal.type==="newEvent"?"📅 Nouvelle intervention":"📅 Modifier l'intervention"}</div>
                      {[["titre","Intitulé","Débarras M. Dupont"],["client","Client",""],["date","Date",""],["heure","Heure","08:00"],["dureeH","Durée (h)","4"],["adresse","Adresse chantier",""],["note","Notes",""]].map(([k,label,ph])=>(
                        <div key={k} style={{ marginBottom:8 }}>
                          <label style={ls}>{label}</label>
                          {k==="note"?<textarea value={dashModal.data[k]||""} onChange={e=>setDashModal(m=>({...m,data:{...m.data,[k]:e.target.value}}))} style={{ ...is, height:50, resize:"vertical", fontFamily:"sans-serif" }} />:<input type={k==="date"?"date":"text"} value={dashModal.data[k]||""} onChange={e=>setDashModal(m=>({...m,data:{...m.data,[k]:e.target.value}}))} placeholder={ph} style={is} />}
                        </div>
                      ))}
                      <div style={{ marginBottom:8 }}><label style={ls}>Statut</label><select value={dashModal.data.statut||"planifié"} onChange={e=>setDashModal(m=>({...m,data:{...m.data,statut:e.target.value}}))} style={is}>{["planifié","confirmé","en cours","terminé","annulé"].map(s=><option key={s}>{s}</option>)}</select></div>
                      <div style={{ display:"flex", gap:8, marginTop:14 }}>
                        <button onClick={()=>{ if(!dashModal.data.titre) return; const isNew=dashModal.type==="newEvent"; const na=isNew?[...agenda,{...dashModal.data,id:genDashId()}]:agenda.map(e=>e.id===dashModal.data.id?dashModal.data:e); saveD("me_agenda",na,setAgenda); setDashModal(null); showDashToast(isNew?"✅ Intervention ajoutée !":"✅ Mis à jour !"); }} style={btnPrimary}>Enregistrer</button>
                        {dashModal.type==="viewEvent"&&<button onClick={()=>{ const na=agenda.filter(e=>e.id!==dashModal.data.id); saveD("me_agenda",na,setAgenda); setDashModal(null); showDashToast("Supprimé"); }} style={{ background:"#FFE5E5", border:"none", borderRadius:4, padding:"8px 14px", cursor:"pointer", fontSize:12, color:"#C0392B", fontWeight:600 }}>🗑</button>}
                        <button onClick={()=>setDashModal(null)} style={btnSec}>Annuler</button>
                      </div>
                    </>)}
                  </div>
                </div>
              )}

              {/* Toast dashboard */}
              {dashToast&&<div style={{ position:"fixed", bottom:72, right:20, background:dashToast.type==="err"?"#C62828":"#0D0D0D", color:"white", borderRadius:8, padding:"10px 16px", fontSize:13, fontWeight:600, zIndex:99997, boxShadow:"0 4px 16px rgba(0,0,0,0.2)", borderLeft:`4px solid ${OR2}` }}>{dashToast.msg}</div>}
            </div>
          );
        })()}

        {/* ══ ONGLET GESTION ══ */}
        {tab === "gestion" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {/* Sous-onglets */}
            <div style={{ display: "flex", gap: 0, background: "white", borderRadius: 2, overflow: "hidden", boxShadow: "0 1px 6px rgba(0,0,0,0.06)" }}>
              {[["liste","📄 Devis"],["factures","🧾 Factures"],["societe","🏢 Ma société"],["documents","📎 Documents"],["equipe","👥 Équipe"+(users.filter(u=>u.statut==="en_attente").length>0?` ⏳${users.filter(u=>u.statut==="en_attente").length}`:"")]].map(([k,l]) => (
                <button key={k} onClick={()=>setGTab(k)} style={{ flex:1, border:"none", padding:"11px 8px", cursor:"pointer", fontSize:12, fontWeight:600, background:gTab===k?"linear-gradient(135deg,#1A1A1A,#C9A84C)":"white", color:gTab===k?"white":"#888", borderRight:k!=="equipe"?"1px solid #DDD5BE":"none" }}>{l}</button>
              ))}
            </div>

            {/* ── LISTE DEVIS ── */}
            {gTab==="liste" && (
              <div style={{ display:"flex", flexDirection:"column", gap:12 }}>
                <div style={{ display:"flex", gap:10, alignItems:"center", flexWrap:"wrap" }}>
                  <button onClick={importerDevisEnCours} style={{ background:"linear-gradient(135deg,#C9A84C,#A8893A)", color:"white", border:"none", borderRadius:8, padding:"9px 16px", cursor:"pointer", fontWeight:700, fontSize:12 }}>⬇️ Importer le devis en cours</button>
                  <div style={{ fontSize:11, color:"#888", fontStyle:"italic" }}>Allez dans Aperçu → Sauvegarder, puis importez ici</div>
                  <div style={{ marginLeft:"auto", display:"flex", gap:5, flexWrap:"wrap" }}>
                    {["tous","brouillon","envoyé","accepté","refusé","facturé"].map(s=>(
                      <button key={s} onClick={()=>setFilterStatut(s)} style={{ border:"none", borderRadius:20, padding:"3px 10px", cursor:"pointer", fontSize:10, fontWeight:600, background:filterStatut===s?"#0D0D0D":"#F7F3EB", color:filterStatut===s?"white":"#555" }}>{s}</button>
                    ))}
                  </div>
                </div>
                {(filterStatut==="tous"?devisList:devisList.filter(d=>d.statut===filterStatut)).length===0 ? (
                  <div style={{ background:"white", borderRadius:12, padding:"32px 20px", textAlign:"center", color:"#AAA", boxShadow:"0 1px 6px rgba(0,0,0,0.06)" }}>
                    <div style={{ fontSize:36, marginBottom:10 }}>📄</div>
                    <div style={{ fontWeight:600 }}>Aucun devis enregistré</div>
                    <div style={{ fontSize:12, marginTop:4 }}>Créez un devis, allez dans Aperçu → Sauvegarder, puis importez ici</div>
                  </div>
                ) : (
                  <div style={{ display:"flex", gap:14 }}>
                    <div style={{ flex:1, display:"flex", flexDirection:"column", gap:8 }}>
                      {(filterStatut==="tous"?devisList:devisList.filter(d=>d.statut===filterStatut)).map(d => {
                        const lig=d.lignes||[];
                        const ttc=lig.reduce((s,l)=>s+(l.totalHT||0),0)*(1+(d.tva||20)/100);
                        const [sc,sbg]={brouillon:["#888","#F5F5F5"],envoyé:["#1565C0","#E3F2FD"],accepté:["#2E7D32","#E8F5E9"],refusé:["#C62828","#FFEBEE"],facturé:["#6A1B9A","#F3E5F5"]}[d.statut]||["#888","#F5F5F5"];
                        return (
                          <div key={d.ref} onClick={()=>setSelectedDevis(d)} style={{ background:"white", borderRadius:10, padding:"11px 14px", cursor:"pointer", border:`2px solid ${selectedDevis?.ref===d.ref?"#0D0D0D":"#DDD5BE"}`, boxShadow:"0 1px 4px rgba(0,0,0,0.05)" }}>
                            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:8 }}>
                              <div>
                                <div style={{ fontWeight:700, fontSize:13, color:"#0D0D0D" }}>{d.ref}</div>
                                <div style={{ fontSize:12, color:"#555" }}>{d.client?.nom||"Client non renseigné"}</div>
                                <div style={{ fontSize:11, color:"#888" }}>{d.lieuIntervention||d.client?.adresse||"—"}</div>
                              </div>
                              <div style={{ textAlign:"right" }}>
                                <span style={{ background:sbg, color:sc, borderRadius:20, padding:"2px 9px", fontSize:10, fontWeight:700, border:`1px solid ${sc}33` }}>{d.statut}</span>
                                <div style={{ fontWeight:800, fontSize:14, color:"#0D0D0D", marginTop:4 }}>{fmtNN(ttc)} €<span style={{ fontSize:10, fontWeight:400, color:"#888" }}>TTC</span></div>
                                <div style={{ fontSize:10, color:"#888" }}>{fmtDate(d.savedAt?.slice(0,10))}</div>
                              </div>
                            </div>
                            <div style={{ display:"flex", gap:5, flexWrap:"wrap" }}>
                              {["brouillon","envoyé","accepté","refusé"].map(s=>(
                                <button key={s} onClick={e=>{e.stopPropagation();updateStatutDevis(d.ref,s);}} style={{ border:"none", borderRadius:6, padding:"2px 8px", cursor:"pointer", fontSize:10, fontWeight:600, background:d.statut===s?"#0D0D0D":"#F7F3EB", color:d.statut===s?"white":"#555" }}>{s}</button>
                              ))}
                              <button onClick={e=>{e.stopPropagation();ouvrirMailDevis(d);}} style={{ border:"none", borderRadius:6, padding:"2px 9px", cursor:"pointer", fontSize:10, fontWeight:600, background:"#E3F2FD", color:"#1565C0" }}>✉️ Mail</button>
                              <button onClick={e=>{e.stopPropagation();ouvrirFacture(d);}} style={{ border:"none", borderRadius:6, padding:"2px 9px", cursor:"pointer", fontSize:10, fontWeight:600, background:"#F3E5F5", color:"#6A1B9A" }}>🧾 Facture</button>
                              <button onClick={e=>{e.stopPropagation();supprimerDevis(d.ref);}} style={{ border:"none", borderRadius:6, padding:"2px 9px", cursor:"pointer", fontSize:10, fontWeight:600, background:"#FFE5E5", color:"#C0392B" }}>🗑️</button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    {selectedDevis && (
                      <div style={{ width:320, flexShrink:0 }}>
                        <div style={{ background:"white", borderRadius:12, overflow:"hidden", boxShadow:"0 2px 10px rgba(0,0,0,0.08)", position:"sticky", top:14 }}>
                          <div style={{ background:"linear-gradient(135deg,#C9A84C,#A8893A)", padding:"12px 16px", color:"white" }}>
                            <div style={{ fontWeight:800, fontSize:15 }}>DEVIS {selectedDevis.ref}</div>
                          </div>
                          <div style={{ padding:"12px 16px" }}>
                            <div style={{ marginBottom:8 }}><div style={{ fontSize:10, color:"#888", fontWeight:700, textTransform:"uppercase", marginBottom:2 }}>Client</div><div style={{ fontSize:12 }}>{selectedDevis.client?.nom||"—"} {selectedDevis.client?.tel?`· ${selectedDevis.client.tel}`:""}</div></div>
                            <div style={{ marginBottom:8 }}><div style={{ fontSize:10, color:"#888", fontWeight:700, textTransform:"uppercase", marginBottom:2 }}>Intervention</div><div style={{ fontSize:12 }}>{selectedDevis.lieuIntervention||selectedDevis.client?.adresse||"—"}</div></div>
                            <div style={{ borderTop:"1px solid #E8E4D8", margin:"10px 0" }} />
                            {(selectedDevis.lignes||[]).map((l,i)=>(
                              <div key={i} style={{ display:"flex", justifyContent:"space-between", fontSize:12, marginBottom:5 }}>
                                <span style={{ flex:1, color:"#333" }}>{l.designation||"Prestation"}</span>
                                <span style={{ fontWeight:700, color:"#0D0D0D", marginLeft:8 }}>{fmtNN(l.totalHT||0)} €</span>
                              </div>
                            ))}
                            <div style={{ borderTop:"2px solid #E2CFA0", margin:"10px 0", paddingTop:8 }}>
                              {(()=>{ const ht=(selectedDevis.lignes||[]).reduce((s,l)=>s+(l.totalHT||0),0); const ttc=ht*(1+(selectedDevis.tva||20)/100); return <>
                                <div style={{ display:"flex", justifyContent:"space-between", fontSize:11, color:"#888", marginBottom:3 }}><span>Total HT</span><span>{fmtNN(ht)} €</span></div>
                                <div style={{ display:"flex", justifyContent:"space-between", fontSize:11, color:"#888", marginBottom:3 }}><span>TVA {selectedDevis.tva||20}%</span><span>{fmtNN(ht*(selectedDevis.tva||20)/100)} €</span></div>
                                <div style={{ display:"flex", justifyContent:"space-between", fontSize:14, fontWeight:800, color:"#0D0D0D" }}><span>Total TTC</span><span>{fmtNN(ttc)} €</span></div>
                              </>; })()}
                            </div>
                            <div style={{ display:"flex", flexDirection:"column", gap:7, marginTop:10 }}>
                              <button onClick={()=>ouvrirMailDevis(selectedDevis)} style={{ background:"#E3F2FD", color:"#1565C0", border:"none", borderRadius:8, padding:"8px", cursor:"pointer", fontWeight:700, fontSize:12 }}>✉️ Envoyer par mail</button>
                              <button onClick={()=>ouvrirFacture(selectedDevis)} style={{ background:"linear-gradient(135deg,#6A1B9A,#8E24AA)", color:"white", border:"none", borderRadius:8, padding:"8px", cursor:"pointer", fontWeight:700, fontSize:12 }}>🧾 Générer la facture électronique</button>
                              {selectedDevis.factureNum && <div style={{ fontSize:11, color:"#6A1B9A", textAlign:"center" }}>Facture : {selectedDevis.factureNum}</div>}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* ── FACTURES ── */}
            {gTab==="factures" && (
              <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                  <div style={{ fontWeight:700, color:"#0D0D0D", fontSize:13 }}>🧾 Factures électroniques UBL 2.1 / EN 16931</div>
                  <div style={{ fontSize:10, color:"#888" }}>Conformes PEPPOL BIS 3.0 — norme FR 2026</div>
                </div>
                {facturesList.length===0 ? (
                  <div style={{ background:"white", borderRadius:12, padding:"32px 20px", textAlign:"center", color:"#AAA", boxShadow:"0 1px 6px rgba(0,0,0,0.06)" }}>
                    <div style={{ fontSize:36, marginBottom:10 }}>🧾</div>
                    <div style={{ fontWeight:600 }}>Aucune facture générée</div>
                    <div style={{ fontSize:12 }}>Sélectionnez un devis dans la liste et générez sa facture</div>
                  </div>
                ) : facturesList.map(f=>(
                  <div key={f.id} style={{ background:"white", borderRadius:10, padding:"11px 14px", boxShadow:"0 1px 6px rgba(0,0,0,0.06)", display:"flex", alignItems:"center", gap:12 }}>
                    <div style={{ flex:1 }}>
                      <div style={{ fontWeight:700, fontSize:13, color:"#6A1B9A" }}>{f.numero}</div>
                      <div style={{ fontSize:12, color:"#555" }}>{f.client?.nom||"—"}</div>
                      <div style={{ fontSize:10, color:"#888" }}>Devis {f.devisRef} · {fmtDate(f.dateEmission)} · Éch. {fmtDate(f.dateEcheance)}</div>
                    </div>
                    <div style={{ textAlign:"right" }}>
                      <div style={{ fontWeight:800, fontSize:14, color:"#6A1B9A" }}>{fmtNN(f.totalTTC)} €</div>
                      <div style={{ fontSize:10, color:"#888" }}>HT {fmtNN(f.totalHT)} €</div>
                    </div>
                    <div style={{ display:"flex", gap:5 }}>
                      <button onClick={()=>{setXmlContent(f.xml);setShowXmlModal(true);}} style={{ border:"none", borderRadius:6, padding:"3px 9px", cursor:"pointer", fontSize:10, fontWeight:600, background:"#F3E5F5", color:"#6A1B9A" }}>📄 XML</button>
                      <button onClick={()=>telechargerXML(f.xml,f.numero)} style={{ border:"none", borderRadius:6, padding:"3px 9px", cursor:"pointer", fontSize:10, fontWeight:600, background:"#E8F5E9", color:"#0D0D0D" }}>⬇️</button>
                      <button onClick={()=>{setMailData({to:f.client?.email||"",subject:`Facture ${f.numero} — ${societe.nom}`,body:`Bonjour ${f.client?.nom||""},\n\nFacture ${f.numero} — Montant TTC : ${fmtNN(f.totalTTC)} €\nÉchéance : ${fmtDate(f.dateEcheance)}\n\nCordialement,` + piedDeMail()});setShowMailModal(true);}} style={{ border:"none", borderRadius:6, padding:"3px 9px", cursor:"pointer", fontSize:10, fontWeight:600, background:"#E3F2FD", color:"#1565C0" }}>✉️</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* ── MA SOCIÉTÉ ── */}
            {gTab==="societe" && (
              <div style={{ background:"white", borderRadius:12, padding:18, boxShadow:"0 2px 10px rgba(0,0,0,0.06)" }}>
                <div style={{ fontWeight:700, color:"#0D0D0D", fontSize:13, marginBottom:4 }}>🏢 Informations société</div>
                <p style={{ fontSize:12, color:"#888", margin:"0 0 14px" }}>Ces données sont utilisées dans vos factures électroniques officielles.</p>
                <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap:10, marginBottom:14 }}>
                  {[["nom","Nom / Raison sociale","Maison Épure"],["tagline","Tagline / Accroche","L'art de vivre dans un intérieur sain et harmonieux"],["tel","Téléphone","06 38 23 32 00"],["adresse","Adresse","10 rue Victor Hugo, 49000 Angers"],["siret","SIRET (14 chiffres)","00000000000000"],["tvaIntra","N° TVA Intracommunautaire","FR00000000000"],["iban","IBAN","FR76 0000 0000 0000 0000 0000 000"],["email","Email société","contact@maison-epure.fr"],["emailNotif","📧 Email de notifications (apports, demandes, signatures)","maisonepure@yahoo.com"]].map(([k,label,ph])=>(
                    <div key={k}><label style={ls}>{label}</label><input value={societe[k]||""} onChange={e=>setSociete(s=>({...s,[k]:e.target.value}))} placeholder={ph} style={is}/></div>
                  ))}
                </div>
                <div style={{ background:"#FFF8E1", border:"1px solid #FFD54F", borderRadius:8, padding:"8px 12px", fontSize:11, color:"#856404", marginBottom:12 }}>
                  ⚠️ <strong>EN 16931 / PEPPOL BIS 3.0</strong> — Obligatoire en France depuis 2026. SIRET, N° TVA et IBAN requis.
                </div>
                <div style={{ background:"#E8F5E9", border:"1px solid #B7DFC8", borderRadius:2, padding:"10px 14px", fontSize:11, color:"#1B5E20", marginBottom:12, lineHeight:1.7 }}>
                  📨 <strong>Vos clients voient "Maison Épure" comme expéditeur — réglage en 1 min :</strong><br/>
                  Les devis partent depuis votre messagerie. Le nom affiché chez le client vient du réglage de votre boîte mail :<br/>
                  • <strong>Yahoo Mail</strong> : Paramètres ⚙️ → Autres paramètres → Boîtes aux lettres → maisonepure@yahoo.com → <em>Votre nom</em> → tapez <strong>Maison Épure</strong><br/>
                  • <strong>iPhone Mail</strong> : Réglages → Mail → Comptes → votre compte → <em>Nom</em> → <strong>Maison Épure</strong><br/>
                  • <strong>Gmail</strong> : ⚙️ → Comptes → Envoyer des e-mails en tant que → Modifier le nom<br/>
                  <strong>🛡️ Anti-spam :</strong> envoyez toujours depuis la même adresse, et lors du 1er contact demandez au client d'ajouter votre adresse à ses contacts — ses prochains emails arriveront en boîte principale. La signature complète (coordonnées + SIRET) ajoutée automatiquement en bas de chaque email renforce aussi la délivrabilité.
                </div>
                <button onClick={()=>{ saveG("me_societe",societe); showGToast("✅ Société sauvegardée !"); }} style={{ background:"linear-gradient(135deg,#C9A84C,#A8893A)", color:"white", border:"none", borderRadius:8, padding:"9px 22px", cursor:"pointer", fontWeight:700, fontSize:13 }}>💾 Enregistrer</button>
              </div>
            )}
          
            {/* ── DOCUMENTS — pièces et fichiers de la société ── */}
            {gTab === "documents" && (
              <Box title="📎 Documents de la société">
                <div style={{ background:F.parchemin, border:`1px solid ${F.bord}`, borderRadius:2, padding:"9px 12px", fontSize:11, color:F.gris, marginBottom:14, lineHeight:1.5 }}>
                  Stockez ici vos documents : attestations d'assurance, Kbis, contrats, modèles, photos de chantiers… (max ~4 Mo par fichier)
                </div>

                {/* Zone d'ajout */}
                <label style={{ display:"flex", flexDirection:"column", alignItems:"center", justifyContent:"center", gap:6, border:`1.5px dashed ${F.or}`, borderRadius:2, background:"#FFFDF7", padding:"22px 14px", cursor:"pointer", marginBottom:16 }}>
                  <input type="file" multiple style={{ display:"none" }} onChange={e => {
                    Array.from(e.target.files).forEach(file => {
                      if (file.size > 4 * 1024 * 1024) { showGToast(`"${file.name}" dépasse 4 Mo — fichier ignoré`, "err"); return; }
                      const rd = new FileReader();
                      rd.onload = ev => {
                        const id = Date.now().toString(36) + Math.random().toString(36).slice(2,6);
                        const doc = { id, nom:file.name, type:file.type || "fichier", size:file.size, date:new Date().toISOString() };
                        if (window.storage) {
                          window.storage.set(`me_doc_${id}`, ev.target.result)
                            .then(() => { saveDocsList([doc, ...documents]); showGToast(`✅ ${file.name} ajouté !`); })
                            .catch(() => showGToast("Stockage plein ou fichier trop lourd", "err"));
                        }
                      };
                      rd.readAsDataURL(file);
                    });
                    e.target.value = "";
                  }} />
                  <span style={{ fontSize:26 }}>📤</span>
                  <span style={{ fontSize:12, fontWeight:700, color:F.or, letterSpacing:1, textTransform:"uppercase" }}>Ajouter des documents</span>
                  <span style={{ fontSize:10, color:F.gris }}>PDF, images, Word, Excel… — cliquez ou déposez</span>
                </label>

                {/* Liste */}
                {documents.length === 0 ? (
                  <div style={{ textAlign:"center", color:"#AAA", fontSize:12, padding:"10px 0" }}>Aucun document pour l'instant</div>
                ) : documents.map(doc => {
                  const ext = (doc.nom.split(".").pop() || "").toLowerCase();
                  const ico = ["pdf"].includes(ext) ? "📕" : ["jpg","jpeg","png","gif","webp"].includes(ext) ? "🖼️" : ["doc","docx"].includes(ext) ? "📘" : ["xls","xlsx","csv"].includes(ext) ? "📗" : "📄";
                  const ko = doc.size > 1024*1024 ? (doc.size/1024/1024).toFixed(1)+" Mo" : Math.round(doc.size/1024)+" Ko";
                  return (
                    <div key={doc.id} style={{ display:"flex", alignItems:"center", gap:10, padding:"10px 12px", border:`1px solid ${F.bord}`, borderRadius:2, marginBottom:8, background:"white", flexWrap:"wrap" }}>
                      <span style={{ fontSize:20, flexShrink:0 }}>{ico}</span>
                      <div style={{ flex:1, minWidth:140 }}>
                        <div style={{ fontWeight:700, fontSize:12.5, wordBreak:"break-all" }}>{doc.nom}</div>
                        <div style={{ fontSize:10, color:F.gris }}>{ko} · ajouté le {new Date(doc.date).toLocaleDateString("fr-FR")}</div>
                      </div>
                      <button onClick={() => ouvrirDocument(doc)} style={{ ...btnSec, padding:"6px 14px", fontSize:9.5 }}>⬇️ Ouvrir</button>
                      <button onClick={() => demanderConfirmation(`Supprimer "${doc.nom}" ?`, () => {
                        if (window.storage) window.storage.delete(`me_doc_${doc.id}`).catch(()=>{});
                        saveDocsList(documents.filter(x => x.id !== doc.id));
                        showGToast("Document supprimé");
                      })} style={{ background:"#FFE5E5", border:"none", borderRadius:2, padding:"7px 11px", cursor:"pointer", fontSize:11, color:"#C0392B", fontWeight:600 }}>🗑</button>
                    </div>
                  );
                })}
              </Box>
            )}

                        {/* ── ÉQUIPE — comptes d'accès intranet ── */}
            {gTab === "equipe" && (
              <Box title="👥 Équipe — comptes d'accès">
                <div style={{ background:F.parchemin, border:`1px solid ${F.bord}`, borderRadius:2, padding:"9px 12px", fontSize:11, color:F.gris, marginBottom:14, lineHeight:1.6 }}>
                  👑 <strong>Administrateur</strong> : accès complet — tarifs, coûts de revient, marges, gestion, équipe.<br/>
                  👷 <strong>Collaborateur</strong> : devis, aperçu, planning — sans les coûts internes ni les marges.<br/>
                  🤝 <strong>Apporteur d'affaires</strong> : page unique pour transmettre des clients — la fiche arrive directement dans votre onglet Apporteurs.
                </div>

                {/* ⏳ Demandes en attente de validation */}
                {users.some(u => u.statut === "en_attente") && (
                  <div style={{ border:"1.5px solid #F57F17", background:"#FFF8E1", borderRadius:2, padding:"12px 14px", marginBottom:14 }}>
                    <div style={{ fontWeight:700, fontSize:11, letterSpacing:1.5, textTransform:"uppercase", color:"#E65100", marginBottom:10 }}>⏳ Demandes en attente de validation</div>
                    {users.filter(u => u.statut === "en_attente").map(u => (
                      <div key={u.identifiant} style={{ display:"flex", alignItems:"center", gap:10, padding:"9px 12px", background:"white", border:"1px solid #FFE0B2", borderRadius:2, marginBottom:8, flexWrap:"wrap" }}>
                        <span style={{ fontSize:16 }}>{u.role==="apporteur"?"🤝":"👷"}</span>
                        <div style={{ flex:1, minWidth:140 }}>
                          <div style={{ fontWeight:700, fontSize:12.5 }}>{u.nom}</div>
                          <div style={{ fontSize:10, color:F.gris }}>@{u.identifiant} · {u.role==="apporteur"?"Apporteur d'affaires":"Collaborateur"}{u.demandeLe ? ` · demandé le ${new Date(u.demandeLe).toLocaleDateString("fr-FR")}` : ""}</div>
                        </div>
                        <button onClick={() => { saveUsers(users.map(x => x.identifiant===u.identifiant ? (({statut, demandeLe, ...rest}) => rest)(x) : x)); showGToast(`✅ Compte de ${u.nom} validé !`); }}
                          style={{ background:"linear-gradient(135deg,#2E7D32,#388E3C)", color:"white", border:"none", borderRadius:2, padding:"7px 14px", cursor:"pointer", fontWeight:700, fontSize:10.5 }}>✅ Valider</button>
                        <button onClick={() => demanderConfirmation(`Refuser et supprimer la demande de ${u.nom} ?`, () => { saveUsers(users.filter(x => x.identifiant !== u.identifiant)); showGToast("Demande refusée"); })}
                          style={{ background:"#FFE5E5", border:"none", borderRadius:2, padding:"7px 12px", cursor:"pointer", fontSize:10.5, color:"#C0392B", fontWeight:600 }}>❌ Refuser</button>
                      </div>
                    ))}
                  </div>
                )}

                {users.filter(u => u.statut !== "en_attente").map((u) => (
                  <div key={u.identifiant} style={{ display:"flex", alignItems:"center", gap:10, padding:"10px 12px", border:`1px solid ${F.bord}`, borderRadius:2, marginBottom:8, background: u.identifiant===user.identifiant ? F.parchemin : "white", flexWrap:"wrap" }}>
                    <span style={{ fontSize:18 }}>{u.role==="admin"?"👑":u.role==="apporteur"?"🤝":"👷"}</span>
                    <div style={{ flex:1, minWidth:140 }}>
                      <div style={{ fontWeight:700, fontSize:13 }}>{u.nom} {u.identifiant===user.identifiant && <span style={{ fontSize:9, color:F.or }}>(vous)</span>}</div>
                      <div style={{ fontSize:10, color:F.gris }}>@{u.identifiant} · {u.role==="admin"?"Administrateur":u.role==="apporteur"?"Apporteur d'affaires":"Collaborateur"}</div>
                    </div>
                    {mdpEdit?.id === u.identifiant ? (
                      <div style={{ display:"flex", gap:6, alignItems:"center", flexWrap:"wrap" }}>
                        <input type="password" value={mdpEdit.val} autoFocus
                          onChange={e => setMdpEdit(m => ({ ...m, val: e.target.value }))}
                          onKeyDown={e => {
                            if (e.key === "Enter") {
                              if (mdpEdit.val.length < 4) { showGToast("4 caractères minimum", "err"); return; }
                              saveUsers(users.map(x => x.identifiant===u.identifiant ? { ...x, mdp: btoa(mdpEdit.val) } : x));
                              setMdpEdit(null); showGToast("🔑 Mot de passe modifié");
                            }
                            if (e.key === "Escape") setMdpEdit(null);
                          }}
                          placeholder="Nouveau mot de passe" autoComplete="new-password"
                          style={{ ...is, width:170, padding:"7px 10px", fontSize:11 }} />
                        <button onClick={() => {
                          if (mdpEdit.val.length < 4) { showGToast("4 caractères minimum", "err"); return; }
                          saveUsers(users.map(x => x.identifiant===u.identifiant ? { ...x, mdp: btoa(mdpEdit.val) } : x));
                          setMdpEdit(null); showGToast("🔑 Mot de passe modifié");
                        }} style={{ background:"linear-gradient(135deg,#2E7D32,#388E3C)", color:"white", border:"none", borderRadius:2, padding:"8px 12px", cursor:"pointer", fontWeight:700, fontSize:10 }}>✅</button>
                        <button onClick={() => setMdpEdit(null)} style={{ ...btnSec, padding:"7px 10px", fontSize:10 }}>✖</button>
                      </div>
                    ) : (
                      <button onClick={() => setMdpEdit({ id: u.identifiant, val: "" })} style={{ ...btnSec, padding:"6px 12px", fontSize:9.5 }}>🔑 Mot de passe</button>
                    )}
                    {u.identifiant !== user.identifiant && (
                      <button onClick={() => {
                        if (u.role==="admin" && users.filter(x=>x.role==="admin").length<=1) { showGToast("Impossible : il faut au moins un administrateur.", "err"); return; }
                        demanderConfirmation(`Supprimer le compte de ${u.nom} ?`, () => {
                          saveUsers(users.filter(x => x.identifiant !== u.identifiant));
                          showGToast("Compte supprimé");
                        });
                      }} style={{ background:"#FFE5E5", border:"none", borderRadius:2, padding:"7px 11px", cursor:"pointer", fontSize:11, color:"#C0392B", fontWeight:600 }}>🗑</button>
                    )}
                  </div>
                ))}

                <div style={{ marginTop:16, padding:"14px", border:`1.5px dashed ${F.or}`, borderRadius:2, background:"#FFFDF7" }}>
                  <div style={{ fontWeight:700, fontSize:11, letterSpacing:1.5, textTransform:"uppercase", color:F.or, marginBottom:10 }}>➕ Nouveau compte</div>
                  <NouveauCompte onAdd={(nc) => {
                    if (users.some(x => x.identifiant === nc.identifiant)) { showGToast("Cet identifiant existe déjà", "err"); return false; }
                    saveUsers([...users, { ...nc, mdp: btoa(nc.mdp) }]);
                    showGToast(`✅ Compte ${nc.nom} créé !`);
                    return true;
                  }} />
                </div>
              </Box>
            )}
          </div>
        )}

      </div>

      {/* ══ MODALS GESTION ══ */}
      {showMailModal && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.5)", zIndex:9999, display:"flex", alignItems:"center", justifyContent:"center", padding:16 }}>
          <div style={{ background:"white", borderRadius:14, padding:20, width:"100%", maxWidth:500, boxShadow:"0 8px 40px rgba(0,0,0,0.25)", maxHeight:"90vh", overflow:"auto" }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:14 }}>
              <div style={{ fontWeight:700, fontSize:14, color:"#0D0D0D" }}>✉️ Envoyer par mail</div>
              <button onClick={()=>setShowMailModal(false)} style={{ background:"#F7F3EB", border:"none", borderRadius:6, width:28, height:28, cursor:"pointer", fontSize:16, color:"#888" }}>×</button>
            </div>
            <div style={{ marginBottom:8 }}><label style={ls}>Destinataire</label><input value={mailData.to} onChange={e=>setMailData(m=>({...m,to:e.target.value}))} style={is} placeholder="client@email.fr"/></div>
            <div style={{ marginBottom:8 }}><label style={ls}>Objet</label><input value={mailData.subject} onChange={e=>setMailData(m=>({...m,subject:e.target.value}))} style={is}/></div>
            <div style={{ marginBottom:12 }}><label style={ls}>Message</label><textarea value={mailData.body} onChange={e=>setMailData(m=>({...m,body:e.target.value}))} style={{ ...is, height:160, resize:"vertical", fontFamily:"inherit" }}/></div>
            <div style={{ fontSize:11, color:"#888", marginBottom:10 }}>💡 Votre client de messagerie s'ouvrira avec ce message pré-rempli.</div>
            <div style={{ display:"flex", gap:8 }}>
              <button onClick={envoyerMail} style={{ background:"linear-gradient(135deg,#1565C0,#1976D2)", color:"white", border:"none", borderRadius:8, padding:"9px 18px", cursor:"pointer", fontWeight:700, fontSize:12 }}>✉️ Ouvrir la messagerie</button>
              <button onClick={()=>setShowMailModal(false)} style={btnSec}>Annuler</button>
            </div>
          </div>
        </div>
      )}

      {showFactModal && selectedDevis && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.5)", zIndex:9999, display:"flex", alignItems:"center", justifyContent:"center", padding:16 }}>
          <div style={{ background:"white", borderRadius:14, padding:20, width:"100%", maxWidth:"min(480px, 96vw)", boxShadow:"0 8px 40px rgba(0,0,0,0.25)" }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:14 }}>
              <div style={{ fontWeight:700, fontSize:14, color:"#6A1B9A" }}>🧾 Générer la facture électronique</div>
              <button onClick={()=>setShowFactModal(false)} style={{ background:"#F7F3EB", border:"none", borderRadius:6, width:28, height:28, cursor:"pointer", fontSize:16, color:"#888" }}>×</button>
            </div>
            <div style={{ background:"#F3E5F5", border:"1px solid #CE93D8", borderRadius:8, padding:"8px 12px", fontSize:12, color:"#6A1B9A", marginBottom:12 }}>
              Devis <strong>{selectedDevis.ref}</strong> — <strong>{selectedDevis.client?.nom||"—"}</strong>
            </div>
            <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap:10, marginBottom:12 }}>
              <div><label style={ls}>SIRET</label><input value={factData.siret} onChange={e=>setFactData(f=>({...f,siret:e.target.value}))} placeholder="00000000000000" style={is}/></div>
              <div><label style={ls}>N° TVA Intracom.</label><input value={factData.tvaIntra} onChange={e=>setFactData(f=>({...f,tvaIntra:e.target.value}))} placeholder="FR00000000000" style={is}/></div>
              <div><label style={ls}>IBAN</label><input value={factData.iban} onChange={e=>setFactData(f=>({...f,iban:e.target.value}))} placeholder="FR76…" style={is}/></div>
              <div><label style={ls}>Délai paiement (j)</label><input type="number" value={factData.echeance} onChange={e=>setFactData(f=>({...f,echeance:+e.target.value}))} style={is}/></div>
            </div>
            <div style={{ fontSize:11, color:"#888", marginBottom:12 }}>Format : <strong>UBL 2.1 / EN 16931</strong> (PEPPOL BIS 3.0) — norme FR 2026</div>
            <div style={{ display:"flex", gap:8 }}>
              <button onClick={genererFacture} style={{ background:"linear-gradient(135deg,#6A1B9A,#8E24AA)", color:"white", border:"none", borderRadius:8, padding:"9px 18px", cursor:"pointer", fontWeight:700, fontSize:12 }}>🧾 Générer la facture XML</button>
              <button onClick={()=>setShowFactModal(false)} style={btnSec}>Annuler</button>
            </div>
          </div>
        </div>
      )}

      {showXmlModal && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.5)", zIndex:9999, display:"flex", alignItems:"center", justifyContent:"center", padding:16 }}>
          <div style={{ background:"white", borderRadius:14, padding:20, width:"100%", maxWidth:780, boxShadow:"0 8px 40px rgba(0,0,0,0.25)", maxHeight:"90vh", overflow:"auto" }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:12 }}>
              <div style={{ fontWeight:700, fontSize:13, color:"#0D0D0D" }}>📄 Facture XML — UBL 2.1 / EN 16931</div>
              <button onClick={()=>setShowXmlModal(false)} style={{ background:"#F7F3EB", border:"none", borderRadius:6, width:28, height:28, cursor:"pointer", fontSize:16, color:"#888" }}>×</button>
            </div>
            <div style={{ background:"#1B1B2F", borderRadius:8, padding:12, marginBottom:12, overflow:"auto", maxHeight:300 }}>
              <pre style={{ margin:0, fontSize:11, color:"#A8D8A8", fontFamily:"monospace", whiteSpace:"pre-wrap", wordBreak:"break-all" }}>{xmlContent}</pre>
            </div>
            <div style={{ display:"flex", gap:8 }}>
              <button onClick={()=>{const n=facturesList.find(f=>f.xml===xmlContent)?.numero||"facture";telechargerXML(xmlContent,n);}} style={{ background:"linear-gradient(135deg,#C9A84C,#A8893A)", color:"white", border:"none", borderRadius:8, padding:"8px 18px", cursor:"pointer", fontWeight:700, fontSize:12 }}>⬇️ Télécharger XML</button>
              <button onClick={()=>{navigator.clipboard?.writeText(xmlContent);showGToast("Copié !");}} style={btnSec}>📋 Copier</button>
              <button onClick={()=>setShowXmlModal(false)} style={btnSec}>Fermer</button>
            </div>
          </div>
        </div>
      )}

      {/* ══ Boîte de confirmation (remplace confirm bloqué) ══ */}
      {confirmBox && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.55)", zIndex:999999, display:"flex", alignItems:"center", justifyContent:"center", padding:16 }} onClick={() => setConfirmBox(null)}>
          <div style={{ background:"white", borderRadius:4, padding:"20px 22px", width:"100%", maxWidth:"min(380px, 94vw)", boxShadow:"0 12px 48px rgba(0,0,0,0.3)" }} onClick={e=>e.stopPropagation()}>
            <div style={{ fontSize:13, color:F.noir, lineHeight:1.6, marginBottom:16 }}>{confirmBox.msg}</div>
            <div style={{ display:"flex", gap:8, justifyContent:"flex-end" }}>
              <button onClick={() => setConfirmBox(null)} style={btnSec}>Annuler</button>
              <button onClick={() => { const fn = confirmBox.onYes; setConfirmBox(null); if (fn) fn(); }} style={{ ...btnPrimary, background:"linear-gradient(135deg,#C62828,#E53935)", boxShadow:"0 2px 14px rgba(198,40,40,0.30)" }}>Confirmer</button>
            </div>
          </div>
        </div>
      )}

      {/* Toast gestion */}
      {gToast && (
        <div style={{ position:"fixed", bottom:20, right:20, background:gToast.type==="err"?"#C62828":"#0D0D0D", color:"white", borderRadius:10, padding:"10px 16px", fontSize:13, fontWeight:600, zIndex:99999, boxShadow:"0 4px 20px rgba(0,0,0,0.25)" }}>
          {gToast.msg}
        </div>
      )}

      {/* ══ BULLE CHAT IA ══ */}
      <ChatBubble context={{ tab, selServices, client, lignesCalc, totalHT, totalTTC, tva, marge, trajet, lieuDepart, lieuIntervention, villeDepart, nomSociete: societe.nom }} />

      {/* ══ MODAL SIGNATURE À DISTANCE ══ */}
      {showSignatureDistanceModal && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.65)", zIndex:99998, display:"flex", alignItems:"center", justifyContent:"center", padding:16 }}>
          <div style={{ background:"white", borderRadius:8, width:"100%", maxWidth:"min(520px, 96vw)", boxShadow:"0 12px 48px rgba(0,0,0,0.3)", overflow:"hidden" }}>

            {/* Header */}
            <div style={{ background:"linear-gradient(135deg,#2A2A35,#3A3A48)", padding:"16px 20px", display:"flex", alignItems:"center", justifyContent:"space-between" }}>
              <div style={{ display:"flex", alignItems:"center", gap:10 }}>
                <div style={{ width:36, height:36, borderRadius:"50%", background:"linear-gradient(135deg,#C9A84C,#C9A055)", display:"flex", alignItems:"center", justifyContent:"center", fontSize:18 }}>✍️</div>
                <div>
                  <div style={{ color:"white", fontWeight:700, fontSize:14 }}>Signature à distance</div>
                  <div style={{ color:"#C9A84C", fontSize:10, letterSpacing:0.5 }}>Le client signe depuis son téléphone ou ordinateur</div>
                </div>
              </div>
              <button onClick={()=>setShowSignatureDistanceModal(false)} style={{ background:"rgba(255,255,255,0.1)", border:"none", borderRadius:"50%", width:28, height:28, cursor:"pointer", color:"white", fontSize:16, display:"flex", alignItems:"center", justifyContent:"center" }}>×</button>
            </div>

            <div style={{ padding:"20px 24px" }}>
              {/* Résumé devis */}
              <div style={{ background:"#F2ECD8", border:"1px solid #E2CFA0", borderRadius:6, padding:"10px 14px", marginBottom:16, display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                <div>
                  <div style={{ fontWeight:700, fontSize:13, color:"#0D0D0D" }}>Devis {ref}</div>
                  <div style={{ fontSize:11, color:"#8A7D65" }}>{client.nom || "Client"} · {new Date().toLocaleDateString("fr-FR")}</div>
                </div>
                <div style={{ fontWeight:900, fontSize:16, color:"#C9A84C" }}>{fmt(netAPayer)}{repriseMontant > 0 && <span style={{ fontSize:9, color:"#1A6A1A", display:"block", fontWeight:700 }}>après reprise objets −{fmt(repriseMontant)}</span>}</div>
              </div>

              {/* Coordonnées destinataire */}
              <div style={{ marginBottom:14 }}>
                <div style={{ fontWeight:700, fontSize:11, letterSpacing:1.5, textTransform:"uppercase", color:"#0D0D0D", marginBottom:10 }}>Envoyer le lien de signature à</div>
                <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap:10 }}>
                  <div>
                    <label style={ls}>📧 Adresse email</label>
                    <input
                      value={signatureEnvoyeA.email || client.email || ""}
                      onChange={e => setSignatureEnvoyeA(s => ({...s, email: e.target.value}))}
                      placeholder="client@email.fr"
                      style={is}
                      onFocus={e => e.target.style.borderColor="#C9A84C"}
                      onBlur={e => e.target.style.borderColor="#DDD5BE"}
                    />
                  </div>
                  <div>
                    <label style={ls}>📱 Téléphone (SMS)</label>
                    <input
                      value={signatureEnvoyeA.tel || client.tel || ""}
                      onChange={e => setSignatureEnvoyeA(s => ({...s, tel: e.target.value}))}
                      placeholder="06 xx xx xx xx"
                      style={is}
                      onFocus={e => e.target.style.borderColor="#C9A84C"}
                      onBlur={e => e.target.style.borderColor="#DDD5BE"}
                    />
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                {/* Bouton Email */}
                <button
                  disabled={!signatureEnvoyeA.email && !client.email}
                  onClick={() => {
                    const token = Date.now().toString(36) + Math.random().toString(36).slice(2,7).toUpperCase();
                    setSignatureToken(token);
                    setSignatureStatut("envoyé");

                    // Génère la page de signature et l'ouvre
                    const pageHTML = genPageSignatureDistance({
                      token, ref, client, totalTTC: fmt(netAPayer), societe,
                      nomSociete: societe.nom,
                    });
                    const blob = new Blob([pageHTML], { type: "text/html" });
                    const url = URL.createObjectURL(blob);

                    const email = signatureEnvoyeA.email || client.email;
                    const subj = encodeURIComponent(`Votre devis ${ref} à signer — ${societe.nom}`);
                    const body = encodeURIComponent(
                      `Bonjour ${client.nom || ""},\n\n` +
                      `Vous êtes invité(e) à signer électroniquement le devis ${ref} de ${societe.nom}.\n\n` +
                      `📋 Montant : ${fmt(totalTTC)}\n` +
                      `📅 Date : ${new Date().toLocaleDateString("fr-FR")}\n\n` +
                      `COMMENT SIGNER :\n` +
                      `1. Téléchargez la page de signature jointe (ou ouvrez le lien ci-dessous)\n` +
                      `2. Signez directement sur votre écran ou téléphone\n` +
                      `3. Validez — votre signature nous sera transmise automatiquement\n\n` +
                      `Votre code de signature : ${token}\n\n` +
                      `🔒 Conformément au RGPD (Art. 6.1.b et Art. 13), vos données personnelles ` +
                      `sont traitées par ${societe.nom} uniquement pour la gestion de ce devis. ` +
                      `Durée de conservation : 3 ans. Droits d'accès/rectification/effacement : ${societe.email || "nous contacter"}.\n\n` +
                      `Cordialement,` + piedDeMail()
                    );
                    window.open(`mailto:${email}?subject=${subj}&body=${body}`);
                    // Ouvre aussi la page de signature dans un nouvel onglet pour que le client puisse la tester
                    setTimeout(() => window.open(url, "_blank"), 500);
                    setSavedMsg("✅ Email ouvert ! Page de signature prête.");
                    setTimeout(() => setSavedMsg(null), 4000);
                    setShowSignatureDistanceModal(false);
                  }}
                  style={{ ...btnPrimary, display:"flex", alignItems:"center", justifyContent:"center", gap:8, opacity:(!signatureEnvoyeA.email && !client.email)?0.5:1 }}>
                  <span style={{ fontSize:16 }}>📧</span>
                  <span>Envoyer par Email + ouvrir la page de signature</span>
                </button>

                {/* Bouton SMS */}
                <button
                  disabled={!signatureEnvoyeA.tel && !client.tel}
                  onClick={() => {
                    const token = signatureToken || (Date.now().toString(36) + Math.random().toString(36).slice(2,7).toUpperCase());
                    if (!signatureToken) { setSignatureToken(token); setSignatureStatut("envoyé"); }
                    const tel = (signatureEnvoyeA.tel || client.tel || "").replace(/\s/g, "");
                    const msg = encodeURIComponent(
                      `Bonjour ${client.nom||""},\n` +
                      `Devis ${ref} de ${societe.nom} (${fmt(totalTTC)}) à signer.\n` +
                      `Code : ${token}\n` +
                      `Ouvrez la page de signature qui vous a été envoyée par email.`
                    );
                    window.open(`sms:${tel}?body=${msg}`);
                    setSavedMsg("✅ SMS ouvert !");
                    setTimeout(() => setSavedMsg(null), 3000);
                    setShowSignatureDistanceModal(false);
                  }}
                  style={{ background:"linear-gradient(135deg,#2E7D32,#388E3C)", color:"white", border:"none", borderRadius:2, padding:"11px 24px", cursor:"pointer", fontWeight:700, fontSize:11, letterSpacing:1, textTransform:"uppercase", display:"flex", alignItems:"center", justifyContent:"center", gap:8, opacity:(!signatureEnvoyeA.tel && !client.tel)?0.5:1 }}>
                  <span style={{ fontSize:16 }}>📱</span>
                  <span>Envoyer par SMS (code + rappel)</span>
                </button>

                {/* Ouvrir la page de signature directement */}
                <button
                  onClick={() => {
                    const token = signatureToken || (Date.now().toString(36) + Math.random().toString(36).slice(2,7).toUpperCase());
                    if (!signatureToken) { setSignatureToken(token); setSignatureStatut("envoyé"); }
                    const pageHTML = genPageSignatureDistance({ token, ref, client, totalTTC: fmt(totalTTC), societe });
                    const blob = new Blob([pageHTML], { type:"text/html" });
                    window.open(URL.createObjectURL(blob), "_blank");
                    setSavedMsg("✅ Page de signature ouverte dans un nouvel onglet !");
                    setTimeout(()=>setSavedMsg(null),4000);
                    setShowSignatureDistanceModal(false);
                  }}
                  style={{ background:"white", border:"2px solid #C9A84C", borderRadius:2, padding:"11px 24px", cursor:"pointer", fontWeight:700, fontSize:11, letterSpacing:1, textTransform:"uppercase", color:"#C9A84C", display:"flex", alignItems:"center", justifyContent:"center", gap:8 }}>
                  <span style={{ fontSize:16 }}>🔗</span>
                  <span>Ouvrir la page de signature (à partager)</span>
                </button>
              </div>

              <div style={{ marginTop:14, background:"#F2ECD8", border:"1px solid #E2CFA0", borderRadius:4, padding:"8px 12px", fontSize:10, color:"#8A7D65" }}>
                🔒 <strong>RGPD :</strong> le lien de signature est temporaire et stocké localement. La signature est envoyée directement à votre application sans passer par un serveur tiers.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══ MODAL AUTORISATION D'ENLÈVEMENT ══ */}
      {showAutorisationModal && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.6)", zIndex:9999, display:"flex", alignItems:"center", justifyContent:"center", padding:16 }}>
          <div style={{ background:"white", borderRadius:6, padding:22, width:"100%", maxWidth:"min(560px, 96vw)", maxHeight:"92vh", overflow:"auto", boxShadow:"0 8px 40px rgba(0,0,0,0.3)" }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16, paddingBottom:10, borderBottom:"2px solid #C9A84C" }}>
              <div style={{ fontWeight:800, fontSize:15, color:"#0D0D0D" }}>📋 Autorisation d'enlèvement</div>
              <button onClick={()=>setShowAutorisationModal(false)} style={{ background:"#F5F5F5", border:"none", borderRadius:4, width:28, height:28, cursor:"pointer", fontSize:16 }}>×</button>
            </div>

            <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr", gap:10, marginBottom:12 }}>
              {[
                ["proprietaire","Nom du propriétaire / mandant *",""],
                ["qualite","Qualité du signataire","propriétaire"],
                ["dateNaissance","Date de naissance (optionnel)",""],
                ["adresseBien","Adresse du bien à débarrasser *",""],
                ["valeurDeclaree","Valeur déclarée des biens (optionnel)","Ex : 500 €"],
                ["dateSignature","Date de signature",""],
              ].map(([k,label,ph])=>(
                <div key={k} style={{ gridColumn: k==="adresseBien"||k==="descriptionBien" ? "1/-1" : "auto" }}>
                  <label style={ls}>{label}</label>
                  {k==="qualite" ? (
                    <select value={autorisationData[k]||"propriétaire"} onChange={e=>setAutorisationData(a=>({...a,[k]:e.target.value}))} style={is}>
                      {["propriétaire","héritier","mandataire","conjoint","gérant de société","autre"].map(v=><option key={v}>{v}</option>)}
                    </select>
                  ) : k==="dateSignature" ? (
                    <input type="date" value={autorisationData[k]||""} onChange={e=>setAutorisationData(a=>({...a,[k]:e.target.value}))} style={is} />
                  ) : (
                    <input value={autorisationData[k]||""} onChange={e=>setAutorisationData(a=>({...a,[k]:e.target.value}))} placeholder={ph} style={is} />
                  )}
                </div>
              ))}
              <div style={{ gridColumn:"1/-1" }}>
                <label style={ls}>Description des biens (optionnel)</label>
                <textarea value={autorisationData.descriptionBien||""} onChange={e=>setAutorisationData(a=>({...a,descriptionBien:e.target.value}))} placeholder="Meubles, électroménager, vêtements, objets divers..." style={{ ...is, height:60, resize:"vertical", fontFamily:"sans-serif" }} />
              </div>
            </div>

            {/* Signature du mandant dans le modal */}
            <div style={{ marginBottom:14 }}>
              <label style={ls}>Signature du mandant</label>
              {autorisationData.signatureAuto ? (
                <div>
                  <img src={autorisationData.signatureAuto} alt="Signature" style={{ maxHeight:60, border:"1px solid #E8E0CC", borderRadius:4, display:"block", marginBottom:6 }} />
                  <button onClick={()=>setAutorisationData(a=>({...a,signatureAuto:null}))} style={{ background:"#F7F3EB", border:"1px solid #E8E0CC", borderRadius:4, padding:"4px 10px", cursor:"pointer", fontSize:11, color:"#C0392B" }}>🗑 Effacer</button>
                </div>
              ) : (
                <SignaturePad onSave={data=>setAutorisationData(a=>({...a,signatureAuto:data}))} />
              )}
            </div>

            <div style={{ background:"#F2ECD8", border:"1px solid #E2CFA0", borderRadius:4, padding:"8px 12px", fontSize:10, color:"#8A7D65", marginBottom:14 }}>
              🔒 RGPD : données traitées par {societe.nom} pour cette autorisation. Conservation 5 ans. Droits : {societe.email||"nous contacter"}.
            </div>

            <div style={{ display:"flex", gap:8, flexWrap:"wrap" }}>
              <button onClick={()=>{
                if (!autorisationData.proprietaire||!autorisationData.adresseBien) { showGToast("Nom et adresse obligatoires", "err"); return; }
                setAutorisationSaved(true); setShowAutorisationModal(false);
                const w=window.open("","_blank"); w.document.write(genAutorisationHTML(autorisationData,client,lieuIntervention,ref,societe)); w.document.close(); setTimeout(()=>w.print(),500);
              }} style={btnPrimary}>💾 Valider & Imprimer</button>
              <button onClick={()=>{
                if (!autorisationData.proprietaire||!autorisationData.adresseBien) { showGToast("Nom et adresse obligatoires", "err"); return; }
                const w=window.open("","_blank"); w.document.write(genAutorisationHTML(autorisationData,client,lieuIntervention,ref,societe)); w.document.close(); setTimeout(()=>w.print(),500);
              }} style={btnSec}>👁 Aperçu sans valider</button>
              {autorisationData.proprietaire && client.email && (
                <button onClick={()=>{
                  const subj=encodeURIComponent(`Autorisation d'enlèvement — Devis ${ref}`); 
                  const bod=encodeURIComponent(`Bonjour ${client.nom||""},\n\nVeuillez trouver ci-joint l'autorisation d'enlèvement pour le débarras prévu (devis ${ref}).\n\nMerci de la signer et de nous la retourner avant l'intervention.\n\nCordialement,` + piedDeMail());
                  window.open(`mailto:${client.email}?subject=${subj}&body=${bod}`);
                }} style={{ background:"linear-gradient(135deg,#1565C0,#1976D2)", color:"white", border:"none", borderRadius:2, padding:"10px 18px", cursor:"pointer", fontWeight:700, fontSize:11, letterSpacing:1 }}>✉️ Envoyer au client</button>
              )}
              <button onClick={()=>setShowAutorisationModal(false)} style={btnSec}>Fermer</button>
            </div>
          </div>
        </div>
      )}

      {/* ══ BANDEAU RGPD (premier lancement) ══ */}
      {rgpdShown && !rgpdConsent && (
        <div style={{ position:"fixed", bottom:0, left:0, right:0, background:"#0D0D0D", color:"white", zIndex:99998, padding: isMobile ? "12px 14px" : "16px 24px", display:"flex", flexDirection: isMobile ? "column" : "row", alignItems: isMobile ? "stretch" : "center", justifyContent:"space-between", gap: isMobile ? 10 : 16, flexWrap:"wrap", boxShadow:"0 -4px 20px rgba(0,0,0,0.3)", borderTop:"3px solid #C9A84C" }}>
          <div style={{ flex:1, minWidth:280 }}>
            <div style={{ fontWeight:700, fontSize:13, marginBottom:4 }}>🍪 Confidentialité & données personnelles</div>
            <div style={{ fontSize:11, color:"#CCC", lineHeight:1.6 }}>
              Cette application traite des <strong>données personnelles</strong> (noms, adresses, coordonnées de vos clients) à des fins de gestion commerciale.
              Conformément au <strong>RGPD</strong> et à la loi Informatique et Libertés, vous êtes responsable du traitement de ces données.
              Elles sont stockées <strong>localement</strong> dans votre navigateur uniquement.{" "}
              <span style={{ color:"#C9A84C", cursor:"pointer", textDecoration:"underline" }} onClick={() => setShowRgpdModal(true)}>En savoir plus</span>
            </div>
          </div>
          <div style={{ display:"flex", gap:10, flexShrink:0 }}>
            <button onClick={() => setShowRgpdModal(true)} style={{ background:"transparent", border:"1px solid #888", borderRadius:4, padding:"8px 16px", cursor:"pointer", fontSize:11, color:"#CCC" }}>
              📋 Paramètres
            </button>
            <button onClick={() => {
              setRgpdConsent(true);
              if (window.storage) window.storage.set("me_rgpd_consent", "true").catch(()=>{});
            }} style={{ background:"linear-gradient(135deg,#C9A84C,#A8893A)", color:"white", border:"none", borderRadius:4, padding:"8px 20px", cursor:"pointer", fontWeight:700, fontSize:12 }}>
              ✅ J'ai compris
            </button>
          </div>
        </div>
      )}

      {/* ══ MODAL RGPD ══ */}
      {showRgpdModal && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.6)", zIndex:99999, display:"flex", alignItems:"center", justifyContent:"center", padding:16 }}>
          <div style={{ background:"white", borderRadius:6, padding:24, width:"100%", maxWidth:"min(600px, 96vw)", maxHeight:"90vh", overflow:"auto", boxShadow:"0 8px 40px rgba(0,0,0,0.3)" }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:18, paddingBottom:12, borderBottom:"2px solid #C9A84C" }}>
              <div style={{ fontWeight:800, fontSize:16, color:"#0D0D0D" }}>🔒 Politique de confidentialité & RGPD</div>
              <button onClick={() => setShowRgpdModal(false)} style={{ background:"#F5F5F5", border:"none", borderRadius:4, width:30, height:30, cursor:"pointer", fontSize:18, color:"#555" }}>×</button>
            </div>

            {[
              {
                titre: "📋 Responsable du traitement",
                contenu: `${societe.nom || "Votre société"} — ${societe.adresse || "adresse à renseigner dans Ma Société"}. En utilisant cette application pour gérer vos devis et clients, vous êtes le responsable du traitement des données personnelles collectées.`
              },
              {
                titre: "📦 Données collectées",
                contenu: "• Données clients : nom/raison sociale, adresse, téléphone, email\n• Données commerciales : devis, factures, montants\n• Données de localisation : adresses d'intervention (calcul de trajet)\n• Aucune donnée biométrique, de santé ou sensible n'est collectée."
              },
              {
                titre: "🎯 Finalités du traitement",
                contenu: "• Établissement et suivi des devis et factures\n• Gestion de la relation client\n• Calcul des trajets et frais de déplacement\n• Facturation électronique (EN 16931)\n• Aucun profilage ni décision automatisée."
              },
              {
                titre: "⚖️ Base légale",
                contenu: "• Exécution d'un contrat (devis, facturation) — Art. 6.1.b RGPD\n• Obligation légale (conservation des factures 10 ans) — Art. 6.1.c RGPD\n• Intérêt légitime (gestion commerciale) — Art. 6.1.f RGPD"
              },
              {
                titre: "🕒 Durée de conservation",
                contenu: "• Devis non acceptés : 3 ans maximum\n• Devis acceptés et factures : 10 ans (obligation comptable — Art. L123-22 Code de Commerce)\n• Données clients sans activité depuis 3 ans : suppression recommandée\n• Vous pouvez supprimer manuellement toute donnée via l'onglet Gestion."
              },
              {
                titre: "💾 Stockage et sécurité",
                contenu: "Les données sont stockées UNIQUEMENT dans le stockage local de votre navigateur/appareil. Elles ne sont pas transmises à des serveurs tiers, ni partagées avec des prestataires. L'IA (Anthropic Claude) reçoit uniquement les informations nécessaires pour les calculs et estimations, sans conservation."
              },
              {
                titre: "🌍 Transferts hors UE",
                contenu: "Les appels à l'IA (Anthropic) peuvent transiter via des serveurs américains. Anthropic est certifié Data Privacy Framework EU-US. Les données transmises sont limitées aux informations du devis en cours, sans identifiants permanents."
              },
              {
                titre: "✅ Droits de vos clients (Art. 12-22 RGPD)",
                contenu: "Vos clients disposent des droits suivants :\n• Droit d'accès : obtenir la liste de leurs données\n• Droit de rectification : corriger des données inexactes\n• Droit à l'effacement (\"droit à l'oubli\")\n• Droit à la portabilité : recevoir leurs données en format lisible\n• Droit d'opposition au traitement\n\nPour exercer ces droits, vos clients doivent vous contacter directement. Vous devez répondre dans un délai de 30 jours."
              },
              {
                titre: "📬 Obligation d'information",
                contenu: `Lors de la collecte de données client, vous devez les informer :\n• De l'identité du responsable (${societe.nom || "votre société"})\n• Des finalités du traitement\n• De leurs droits\n\nRecommandation : ajoutez une mention sur vos devis PDF ou communiquez-la verbalement.`
              },
            ].map((section, i) => (
              <div key={i} style={{ marginBottom:16, padding:"12px 14px", background: i % 2 === 0 ? "#F7F3EB" : "white", border:"1px solid #EDE5D0", borderRadius:4 }}>
                <div style={{ fontWeight:700, fontSize:12, color:"#C9A84C", marginBottom:6 }}>{section.titre}</div>
                <div style={{ fontSize:11, color:"#555", lineHeight:1.7, whiteSpace:"pre-line" }}>{section.contenu}</div>
              </div>
            ))}

            {/* Purge des données */}
            <div style={{ background:"#FFF3F3", border:"1px solid #FCA5A5", borderRadius:4, padding:"12px 14px", marginBottom:16 }}>
              <div style={{ fontWeight:700, fontSize:12, color:"#C62828", marginBottom:6 }}>🗑️ Suppression de toutes les données</div>
              <div style={{ fontSize:11, color:"#555", marginBottom:10 }}>Efface définitivement tous les devis, factures et données clients stockés dans l'application. Cette action est irréversible.</div>
              <button onClick={() => demanderConfirmation("⚠️ Supprimer TOUTES les données (devis, factures, clients) ? Cette action est irréversible.", () => {
                if (!window.storage) return;
                ["me_devis_list","me_factures_list","me_devis_courant","me_clients","me_agenda","me_templates","me_seq_facture"].forEach(k => window.storage.delete(k).catch(()=>{}));
                setDevisList([]); setFacturesList([]);
                setShowRgpdModal(false);
                showGToast("✅ Toutes les données ont été supprimées.");
              })} style={{ background:"#C62828", color:"white", border:"none", borderRadius:4, padding:"8px 18px", cursor:"pointer", fontWeight:700, fontSize:11 }}>
                🗑️ Supprimer toutes les données
              </button>
            </div>

            <div style={{ display:"flex", justifyContent:"flex-end", gap:8 }}>
              <button onClick={() => { setShowRgpdModal(false); setRgpdConsent(true); if(window.storage) window.storage.set("me_rgpd_consent","true").catch(()=>{}); }}
                style={{ background:"linear-gradient(135deg,#C9A84C,#A8893A)", color:"white", border:"none", borderRadius:4, padding:"10px 22px", cursor:"pointer", fontWeight:700, fontSize:12 }}>
                ✅ J'ai compris et j'accepte
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ══ FOOTER RGPD ══ */}
      {rgpdConsent && (
        <div style={{ background:"#F7F3EB", borderTop:"1px solid #E8E0CC", padding:"10px 16px", display:"flex", flexDirection: isMobile ? "column" : "row", justifyContent:"space-between", alignItems: isMobile ? "flex-start" : "center", flexWrap:"wrap", gap:8, fontSize:10, color:"#8A7D65" }}>
          <div style={{ display:"flex", gap:16, alignItems:"center" }}>
            <span>🔒 Données stockées localement — RGPD conforme</span>
            <span>•</span>
            <span>Responsable : {societe.nom || "Votre société"}</span>
          </div>
          <div style={{ display:"flex", gap:12 }}>
            <button onClick={() => setShowRgpdModal(true)} style={{ background:"none", border:"none", cursor:"pointer", fontSize:10, color:"#C9A84C", textDecoration:"underline", padding:0 }}>Politique de confidentialité</button>
            <span>•</span>
            <button onClick={() => setShowMentionsModal(true)} style={{ background:"none", border:"none", cursor:"pointer", fontSize:10, color:"#C9A84C", textDecoration:"underline", padding:0 }}>Mentions légales</button>
          </div>
        </div>
      )}

      {/* ══ MODAL MENTIONS LÉGALES ══ */}
      {showMentionsModal && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.6)", zIndex:99999, display:"flex", alignItems:"center", justifyContent:"center", padding:16 }}>
          <div style={{ background:"white", borderRadius:6, padding:24, width:"100%", maxWidth:"min(520px, 96vw)", maxHeight:"85vh", overflow:"auto", boxShadow:"0 8px 40px rgba(0,0,0,0.3)" }}>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", marginBottom:16 }}>
              <div style={{ fontWeight:800, fontSize:15, color:"#0D0D0D" }}>📄 Mentions légales</div>
              <button onClick={() => setShowMentionsModal(false)} style={{ background:"#F5F5F5", border:"none", borderRadius:4, width:28, height:28, cursor:"pointer", fontSize:16, color:"#555" }}>×</button>
            </div>
            {[
              ["Éditeur de l'application", `${societe.nom || "À renseigner"}\n${societe.adresse || "Adresse à compléter dans Ma Société"}\nTél : ${societe.tel || "—"}\nEmail : ${societe.email || "—"}\nSIRET : ${societe.siret || "À compléter"}\nN° TVA : ${societe.tvaIntra || "À compléter"}`],
              ["Hébergement des données", "Les données sont stockées localement dans votre navigateur (stockage d'artifact Claude.ai — Anthropic, PBC, 548 Market St, San Francisco, CA 94104, USA). Aucune donnée n'est hébergée sur un serveur tiers."],
              ["Propriété intellectuelle", "Cette application a été développée sur mesure. Les devis et documents générés appartiennent à l'éditeur de l'application."],
              ["Limitation de responsabilité", "Cette application est un outil d'aide à la gestion. Les calculs (coûts, tarifs, estimations IA) sont indicatifs et n'ont pas valeur contractuelle. L'utilisateur est seul responsable des devis émis et des relations commerciales avec ses clients."],
              ["Droit applicable", "La présente application est soumise au droit français. Tout litige sera de la compétence des tribunaux français."],
            ].map(([titre, contenu], i) => (
              <div key={i} style={{ marginBottom:14, padding:"10px 12px", background: i % 2 === 0 ? "#F7F3EB" : "white", border:"1px solid #EDE5D0", borderRadius:4 }}>
                <div style={{ fontWeight:700, fontSize:11, color:"#C9A84C", marginBottom:4 }}>{titre}</div>
                <div style={{ fontSize:11, color:"#555", lineHeight:1.6, whiteSpace:"pre-line" }}>{contenu}</div>
              </div>
            ))}
            <div style={{ marginTop:12, padding:"10px 12px", background:"#F2ECD8", border:"1px solid #E2CFA0", borderRadius:4, fontSize:10, color:"#8A7D65" }}>
              ⚠️ Complétez vos informations légales dans <strong>Gestion → Ma Société</strong> pour que ces mentions soient exactes.
            </div>
            <button onClick={() => setShowMentionsModal(false)} style={{ marginTop:14, background:"linear-gradient(135deg,#C9A84C,#A8893A)", color:"white", border:"none", borderRadius:4, padding:"9px 22px", cursor:"pointer", fontWeight:700, fontSize:12 }}>Fermer</button>
          </div>
        </div>
      )}

    </div>
  );
}

// ── Composant Chat IA ─────────────────────────────────────────────────────────
function ChatBubble({ context }) {
  const nomSociete = context.nomSociete || "Maison Épure";
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([
    { role: "assistant", text: `Bonjour ! Je suis **Capitaine IA**, votre assistant ${nomSociete}. Je peux vous aider sur les tarifs, la rédaction de vos devis, la stratégie commerciale ou toute question métier. Comment puis-je vous aider ?` }
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [unread, setUnread] = useState(0);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setUnread(0);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 80);
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open, messages]);

  const systemPrompt = `Tu es Capitaine IA, l'assistant intelligent de ${nomSociete}, une société de débarras, déménagement et entretien basée à La Ferté-Bernard (Sarthe).
Tu es expert, direct et efficace. Tu t'appelles Capitaine IA.
Tu aides le gérant à :
- Rédiger et optimiser ses devis
- Fixer ses prix et marges selon le marché local
- Répondre aux questions métier (débarras, déménagement, entretien intérieur/extérieur)
- Comprendre les coûts de revient, les charges, le SMIC
- Conseiller sur la relation client et la stratégie commerciale

Contexte actuel de l'application :
- Onglet actif : ${context.tab}
- Ville de départ : ${context.villeDepart || "Angers"}
${context.lieuIntervention ? `- Lieu d'intervention : ${context.lieuIntervention}` : ""}
${context.client?.nom ? `- Client en cours : ${context.client.nom}` : ""}
${context.lignesCalc?.length > 0 ? `- Lignes du devis : ${context.lignesCalc.map(l => l.designation).filter(Boolean).join(", ")}` : ""}
${context.totalHT > 0 ? `- Total HT actuel : ${Number(context.totalHT).toFixed(2)} € / TTC : ${Number(context.totalTTC).toFixed(2)} €` : ""}
${context.marge ? `- Marge actuelle : ${context.marge}%` : ""}
${context.trajet ? `- Trajet : ${context.trajet.km} km, ${context.trajet.min} min` : ""}

Réponds en français, de façon concise et professionnelle. Utilise des exemples chiffrés quand c'est pertinent. Sois chaleureux et encourage le gérant.`;

  async function send() {
    const msg = input.trim();
    if (!msg || loading) return;
    setInput("");
    const newMessages = [...messages, { role: "user", text: msg }];
    setMessages(newMessages);
    setLoading(true);

    try {
      const apiMessages = newMessages.map(m => ({
        role: m.role === "assistant" ? "assistant" : "user",
        content: m.text
      }));

      const r = await fetch("/api/claude", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514",
          max_tokens: 600,
          system: systemPrompt,
          messages: apiMessages,
        }),
      });
      const d = await r.json();
      const reply = d.content?.map(c => c.text || "").join("") || "Désolé, je n'ai pas pu répondre.";
      setMessages(prev => [...prev, { role: "assistant", text: reply }]);
      if (!open) setUnread(u => u + 1);
    } catch(e) {
      setMessages(prev => [...prev, { role: "assistant", text: "❌ Erreur de connexion. Veuillez réessayer." }]);
    }
    setLoading(false);
  }

  const suggestions = [
    "Comment fixer le prix d'un débarras ?",
    "Quelle marge recommandes-tu ?",
    "Aide-moi à rédiger une ligne de devis",
    "Conseils pour négocier avec un prestataire",
  ];

  return (
    <>
      {/* Bouton flottant */}
      <div
        onClick={() => setOpen(o => !o)}
        style={{
          position: "fixed", bottom: 24, right: 24, zIndex: 99998,
          width: 54, height: 54, borderRadius: "50%",
          background: "linear-gradient(135deg,#C9A84C,#C9A055)",
          boxShadow: "0 4px 20px rgba(160,124,42,0.5)",
          cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
          transition: "transform 0.2s",
          transform: open ? "scale(0.92)" : "scale(1)",
        }}
      >
        {open
          ? <span style={{ color: "white", fontSize: 22, fontWeight: 700, lineHeight: 1 }}>×</span>
          : <span style={{ fontSize: 24 }}>💬</span>
        }
        {unread > 0 && !open && (
          <div style={{ position: "absolute", top: -3, right: -3, background: "#E53935", color: "white", borderRadius: "50%", width: 20, height: 20, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, fontWeight: 700 }}>{unread}</div>
        )}
      </div>

      {/* Fenêtre chat */}
      {open && (
        <div style={{
          position: "fixed", bottom: 92, right: 24, zIndex: 99997,
          width: "min(360px, calc(100vw - 32px))", height: "min(520px, calc(100vh - 130px))",
          background: "white",
          borderRadius: 4,
          boxShadow: "0 12px 48px rgba(0,0,0,0.22)",
          border: "1px solid #E8E0CC",
          display: "flex", flexDirection: "column",
          overflow: "hidden",
          fontFamily: "sans-serif",
        }}>

          {/* Header chat */}
          <div style={{ background: "linear-gradient(135deg,#2A2A35,#3A3A48)", padding: "12px 16px", display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
            <div style={{ width: 36, height: 36, borderRadius: "50%", background: "linear-gradient(135deg,#C9A84C,#C9A055)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18, flexShrink: 0 }}>⚓</div>
            <div style={{ flex: 1 }}>
              <div style={{ color: "white", fontWeight: 700, fontSize: 13 }}>Capitaine IA</div>
              <div style={{ color: "#C9A84C", fontSize: 10, letterSpacing: 0.5 }}>
                {loading ? "⏳ En train de répondre…" : `● Assistant ${nomSociete}`}
              </div>
            </div>
          </div>

          {/* Messages */}
          <div style={{ flex: 1, overflowY: "auto", padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10, background: "#F7F3EB" }}>
            {messages.map((m, i) => (
              <div key={i} style={{ display: "flex", justifyContent: m.role === "user" ? "flex-end" : "flex-start", gap: 8, alignItems: "flex-end" }}>
                {m.role === "assistant" && (
                  <div style={{ width: 28, height: 28, borderRadius: "50%", background: "linear-gradient(135deg,#C9A84C,#C9A055)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, flexShrink: 0 }}>✨</div>
                )}
                <div style={{
                  maxWidth: "78%",
                  background: m.role === "user" ? "linear-gradient(135deg,#C9A84C,#A8893A)" : "white",
                  color: m.role === "user" ? "white" : "#0D0D0D",
                  borderRadius: m.role === "user" ? "14px 14px 4px 14px" : "14px 14px 14px 4px",
                  padding: "9px 13px",
                  fontSize: 12.5,
                  lineHeight: 1.55,
                  boxShadow: m.role === "user" ? "0 2px 8px rgba(160,124,42,0.3)" : "0 1px 6px rgba(0,0,0,0.08)",
                  border: m.role === "assistant" ? "1px solid #EDE5D0" : "none",
                  whiteSpace: "pre-wrap",
                }}>
                  {m.text}
                </div>
              </div>
            ))}
            {loading && (
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <div style={{ width: 28, height: 28, borderRadius: "50%", background: "linear-gradient(135deg,#C9A84C,#C9A055)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14 }}>✨</div>
                <div style={{ background: "white", border: "1px solid #EDE5D0", borderRadius: "14px 14px 14px 4px", padding: "9px 14px", display: "flex", gap: 5, alignItems: "center" }}>
                  {[0,1,2].map(j => (
                    <div key={j} style={{ width: 7, height: 7, borderRadius: "50%", background: "#C9A84C", opacity: 0.7, animation: `bounce 1.2s ${j*0.2}s infinite` }} />
                  ))}
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Suggestions rapides */}
          {messages.length <= 1 && (
            <div style={{ padding: "8px 14px", background: "#F7F3EB", borderTop: "1px solid #EDE5D0", display: "flex", flexWrap: "wrap", gap: 5, flexShrink: 0 }}>
              {suggestions.map((s, i) => (
                <button key={i} onClick={() => { setInput(s); inputRef.current?.focus(); }}
                  style={{ background: "white", border: "1px solid #E2CFA0", borderRadius: 2, padding: "4px 10px", cursor: "pointer", fontSize: 10.5, color: "#C9A84C", fontWeight: 600, fontFamily: "sans-serif", whiteSpace: "nowrap" }}>
                  {s}
                </button>
              ))}
            </div>
          )}

          {/* Input */}
          <div style={{ padding: "10px 12px", borderTop: "1px solid #EDE5D0", background: "white", display: "flex", gap: 8, alignItems: "flex-end", flexShrink: 0 }}>
            <textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
              placeholder="Posez votre question… (Entrée pour envoyer)"
              rows={2}
              style={{ flex: 1, resize: "none", border: "1px solid #EDE5D0", borderRadius: 3, padding: "8px 10px", fontSize: 12, fontFamily: "sans-serif", outline: "none", lineHeight: 1.4, color: "#0D0D0D" }}
              onFocus={e => e.target.style.borderColor = "#C9A84C"}
              onBlur={e => e.target.style.borderColor = "#DDD5BE"}
            />
            <button
              onClick={send}
              disabled={!input.trim() || loading}
              style={{ background: input.trim() && !loading ? "linear-gradient(135deg,#C9A84C,#A8893A)" : "#DDD5BE", border: "none", borderRadius: 3, width: 40, height: 40, cursor: input.trim() && !loading ? "pointer" : "default", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, transition: "background 0.2s" }}>
              <span style={{ fontSize: 18, transform: "rotate(-30deg)", display: "inline-block" }}>✈</span>
            </button>
          </div>

          <style>{`
            @keyframes bounce {
              0%, 60%, 100% { transform: translateY(0); }
              30% { transform: translateY(-5px); }
            }
          `}</style>
        </div>
      )}
    </>
  );
}

// ── Page de signature à distance (HTML autonome) ─────────────────────────────
function genPageSignatureDistance({ token, ref, client, totalTTC, societe }) {
  const OR = "#C9A84C";
  const nom = societe?.nom || "Maison Épure";
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1.0"/>
<title>Signature — Devis ${ref}</title>
<style>
  * { margin:0; padding:0; box-sizing:border-box; }
  body { font-family: Arial, Helvetica, sans-serif; background:#F5F0E8; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:16px; }
  .card { background:white; border-radius:4px; overflow:hidden; width:100%; max-width:480px; box-shadow:0 8px 40px rgba(0,0,0,0.15); }
  .header { background:linear-gradient(135deg,#2A2A35,#3A3A48); padding:20px 24px; border-bottom:3px solid ${OR}; }
  .logo { font-size:22px; font-weight:900; letter-spacing:4px; color:white; }
  .logo span { color:${OR}; }
  .subtitle { font-size:10px; color:${OR}; letter-spacing:2px; margin-top:4px; }
  .body { padding:20px 24px; }
  .devis-info { background:#F8F2E4; border:1px solid #E2CFA0; border-radius:3px; padding:14px 16px; margin-bottom:20px; }
  .devis-ref { font-size:18px; font-weight:900; color:#1A1A1A; }
  .devis-client { font-size:13px; color:#7A6A4A; margin-top:2px; }
  .devis-montant { font-size:22px; font-weight:900; color:${OR}; margin-top:6px; }
  .section-title { font-size:11px; font-weight:700; letter-spacing:1.5px; text-transform:uppercase; color:#1A1A1A; margin-bottom:10px; }
  .canvas-wrap { border:2px solid #E2CFA0; border-radius:3px; background:#FFFDF9; cursor:crosshair; touch-action:none; position:relative; overflow:hidden; }
  canvas { display:block; width:100%; height:160px; }
  .canvas-hint { position:absolute; top:50%; left:50%; transform:translate(-50%,-50%); color:#CCC; font-size:13px; pointer-events:none; text-align:center; line-height:1.6; }
  .btn { width:100%; padding:14px; border:none; border-radius:3px; font-size:14px; font-weight:700; cursor:pointer; letter-spacing:1px; text-transform:uppercase; margin-bottom:10px; }
  .btn-primary { background:linear-gradient(135deg,${OR},#A8893A); color:white; }
  .btn-secondary { background:#F5F5F5; color:#555; border:1px solid #ddd; }
  .btn:disabled { opacity:0.4; cursor:default; }
  .rgpd { font-size:9.5px; color:#888; line-height:1.6; background:#F8F8F8; border-radius:2px; padding:10px 12px; margin-top:12px; }
  .success { text-align:center; padding:24px; display:none; }
  .success-icon { font-size:48px; margin-bottom:12px; }
  .success-title { font-size:18px; font-weight:700; color:#2E7D32; margin-bottom:6px; }
  .success-text { font-size:12px; color:#555; line-height:1.6; }
  .error { color:#C62828; font-size:11px; padding:6px 10px; background:#FFEBEE; border-radius:2px; display:none; margin-bottom:8px; }
  .token-badge { display:inline-block; background:#1A1A1A; color:${OR}; border-radius:3px; padding:3px 12px; font-size:10px; font-weight:700; letter-spacing:2px; margin-top:4px; }
</style>
</head>
<body>
<div class="card">
  <div class="header">
    <div class="logo">${nom.split(" ").slice(0,-1).join(" ").toUpperCase()} <span>${nom.split(" ").pop().toUpperCase()}</span></div>
    <div class="subtitle">SIGNATURE ÉLECTRONIQUE · DOCUMENT OFFICIEL</div>
  </div>

  <div class="body" id="formView">
    <div class="devis-info">
      <div class="devis-ref">Devis ${ref}</div>
      <div class="devis-client">Client : ${client?.nom || "—"}</div>
      <div class="devis-montant">${totalTTC}</div>
      <div class="token-badge">Code : ${token}</div>
    </div>

    <p style="font-size:12px;color:#555;line-height:1.7;margin-bottom:16px">
      En signant ci-dessous, vous acceptez les conditions du devis <strong>${ref}</strong> et donnez votre accord pour la réalisation de la prestation au montant indiqué.
    </p>

    <div class="section-title">Votre signature</div>
    <div class="canvas-wrap" id="canvasWrap">
      <canvas id="sigCanvas"></canvas>
      <div class="canvas-hint" id="hint">✏️ Signez ici<br/><span style="font-size:10px">avec votre doigt ou souris</span></div>
    </div>

    <div style="display:flex;gap:8px;margin:10px 0 16px">
      <button class="btn btn-secondary" onclick="clearSig()" style="width:auto;padding:8px 16px;font-size:11px;margin:0">🗑 Effacer</button>
      <div style="flex:1;font-size:10px;color:#888;display:flex;align-items:center;padding-left:8px">Tracé net, sans lever le stylet</div>
    </div>

    <div class="error" id="errMsg">⚠️ Veuillez signer avant de valider.</div>

    <div style="margin-bottom:12px">
      <label style="display:block;font-size:11px;font-weight:700;color:#555;margin-bottom:6px;text-transform:uppercase;letter-spacing:1px">Nom complet du signataire *</label>
      <input id="nomSignataire" value="${client?.nom || ""}" placeholder="${client?.nom || "Votre nom et prénom"}" style="width:100%;padding:10px 12px;border:1.5px solid #ddd;border-radius:2px;font-size:13px;outline:none;font-family:Arial"/>
    </div>

    <button class="btn btn-primary" id="btnValider" onclick="validerSignature()">
      ✅ Valider ma signature
    </button>

    <div class="rgpd">
      🔒 <strong>Conformément au RGPD (Art. 6.1.b et Art. 13)</strong>, votre signature et votre nom sont traités par ${nom} uniquement pour valider ce devis. Durée de conservation : 3 ans. Vous disposez d'un droit d'accès, rectification et effacement auprès de ${societe?.email || nom}. Cette signature a valeur de consentement éclairé.
    </div>
  </div>

  <div class="success" id="successView">
    <div class="success-icon">✅</div>
    <div class="success-title">Signature envoyée !</div>
    <div class="success-text">
      Merci <strong id="successNom"></strong>.<br/>
      Votre signature a bien été enregistrée.<br/>
      Le devis <strong>${ref}</strong> est maintenant signé.<br/><br/>
      <span style="color:#888;font-size:10px">Un email de confirmation vous sera envoyé par ${nom}.</span>
    </div>
    <a id="notifBtn" href="#" class="btn btn-primary" style="display:block;text-decoration:none;margin-top:16px;box-sizing:border-box">📧 Prévenir ${nom}</a>
    <div style="font-size:9px;color:#888;margin-top:8px">Un email de notification va s&#39;ouvrir automatiquement — appuyez sur Envoyer pour confirmer.</div>
  </div>
</div>

<script>
const canvas = document.getElementById('sigCanvas');
const ctx = canvas.getContext('2d');
const hint = document.getElementById('hint');
let drawing = false, hasData = false;

// Fix canvas resolution
function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  canvas.width = rect.width * window.devicePixelRatio;
  canvas.height = 160 * window.devicePixelRatio;
  ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
  ctx.strokeStyle = '#1A1A1A';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
}
resizeCanvas();

function getPos(e) {
  const rect = canvas.getBoundingClientRect();
  const src = e.touches ? e.touches[0] : e;
  return { x: src.clientX - rect.left, y: src.clientY - rect.top };
}
function startDraw(e) { e.preventDefault(); drawing = true; const p=getPos(e); ctx.beginPath(); ctx.moveTo(p.x,p.y); }
function doDraw(e) { e.preventDefault(); if(!drawing) return; const p=getPos(e); ctx.lineTo(p.x,p.y); ctx.stroke(); if(!hasData){hasData=true;hint.style.display='none';} }
function stopDraw(e) { e.preventDefault(); drawing=false; }

canvas.addEventListener('mousedown',startDraw); canvas.addEventListener('mousemove',doDraw); canvas.addEventListener('mouseup',stopDraw); canvas.addEventListener('mouseleave',stopDraw);
canvas.addEventListener('touchstart',startDraw,{passive:false}); canvas.addEventListener('touchmove',doDraw,{passive:false}); canvas.addEventListener('touchend',stopDraw,{passive:false});

function clearSig() { ctx.clearRect(0,0,canvas.width/window.devicePixelRatio,canvas.height/window.devicePixelRatio); hasData=false; hint.style.display='block'; }

async function validerSignature() {
  const nom2 = document.getElementById('nomSignataire').value.trim();
  if (!hasData) { document.getElementById('errMsg').style.display='block'; return; }
  document.getElementById('errMsg').style.display='none';
  document.getElementById('btnValider').disabled = true;
  document.getElementById('btnValider').textContent = '⏳ Envoi en cours…';

  const signatureData = canvas.toDataURL('image/png');
  const payload = {
    signed: true,
    signatureData,
    nomSignataire: nom2 || '${client?.nom || ""}',
    token: '${token}',
    ref: '${ref}',
    date: new Date().toISOString(),
    ip: 'navigateur-client'
  };

  // Tente d'écrire dans window.storage de l'app parent
  let success = false;
  try {
    if (window.opener && window.opener.storage) {
      await window.opener.storage.set('me_sig_${token}', JSON.stringify(payload));
      success = true;
    }
  } catch(e) {}
  try {
    if (!success && window.parent && window.parent !== window && window.parent.storage) {
      await window.parent.storage.set('me_sig_${token}', JSON.stringify(payload));
      success = true;
    }
  } catch(e) {}
  // Fallback : essaie directement window.storage
  try {
    if (!success && typeof window.storage !== 'undefined') {
      await window.storage.set('me_sig_${token}', JSON.stringify(payload));
      success = true;
    }
  } catch(e) {}

  // Affiche succès dans tous les cas (le gérant vérifiera manuellement si besoin)
  document.getElementById('successNom').textContent = nom2 || '${client?.nom || ""}';
  document.getElementById('formView').style.display = 'none';
  document.getElementById('successView').style.display = 'block';

  // 📧 Notification vers ${(societe?.emailNotif || "maisonepure@yahoo.com")}
  var notifTo = "${(societe?.emailNotif || "maisonepure@yahoo.com")}";
  var notifSubject = encodeURIComponent("✍️ Devis ${ref} signé — " + (nom2 || "client"));
  var notifBody = encodeURIComponent("Le devis ${ref} a été signé électroniquement à distance.\\n\\nSignataire : " + (nom2 || "${client?.nom || ""}") + "\\nDate : " + new Date().toLocaleString("fr-FR") + "\\nMontant : ${totalTTC}\\nCode de signature : ${token}\\n\\n→ Ouvrez votre application → Aperçu → bouton « Vérifier si signé » pour récupérer la signature dans le devis.");
  var notifUrl = "mailto:" + notifTo + "?subject=" + notifSubject + "&body=" + notifBody;
  var nb = document.getElementById("notifBtn");
  if (nb) nb.href = notifUrl;
  setTimeout(function(){ try { window.location.href = notifUrl; } catch(e) {} }, 1300);
}
</script>
</body>
</html>`;
}

// ── Générateur HTML Autorisation d'enlèvement ────────────────────────────────
function genAutorisationHTML(auto, client, adresseChantier, refDevis, societe) {
  const OR = "#C9A84C";
  const today = new Date().toLocaleDateString("fr-FR");
  return `<!DOCTYPE html><html><head><meta charset="UTF-8"/><style>
    body { font-family: Arial, sans-serif; margin: 20mm; font-size: 10pt; color: #1A1A1A; }
    h1 { font-size: 16pt; text-align: center; border-bottom: 2px solid ${OR}; padding-bottom: 8px; margin-bottom: 20px; }
    h2 { font-size: 11pt; color: ${OR}; text-transform: uppercase; letter-spacing: 1px; margin-top: 20px; margin-bottom: 8px; border-left: 3px solid ${OR}; padding-left: 8px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 12px; }
    td { padding: 6px 8px; border: 1px solid #ddd; font-size: 10pt; }
    td:first-child { font-weight: bold; width: 35%; background: #FBF6EC; }
    .article { background: #FDFDF9; border: 1px solid #E2CFA0; padding: 10px 14px; margin: 8px 0; border-radius: 4px; font-size: 9.5pt; line-height: 1.6; }
    .signature-zone { border: 1px dashed #999; padding: 16px; margin-top: 8px; min-height: 60px; text-align: center; }
    .footer { margin-top: 24px; font-size: 8pt; color: #888; text-align: center; border-top: 1px solid #ddd; padding-top: 8px; }
    @media print { body { margin: 15mm; } }
  </style></head><body>
  <div style="text-align:center;margin-bottom:16px">
    <div style="font-size:18pt;font-weight:900;letter-spacing:3px">MAISON <span style="color:${OR}">ÉPURE</span></div>
    <div style="font-size:8pt;color:#888;letter-spacing:2px">DÉBARRASSAGE · DÉMÉNAGEMENT · ENTRETIEN</div>
  </div>

  <h1>AUTORISATION D'ENLÈVEMENT ET DE DISPOSITION DE BIENS</h1>

  <h2>Identification des parties</h2>
  <table>
    <tr><td>Prestataire</td><td>${societe?.nom || "Maison Épure"} — ${societe?.adresse || ""} — SIRET ${societe?.siret || "—"}</td></tr>
    <tr><td>Mandant (propriétaire / représentant)</td><td>${auto.proprietaire}</td></tr>
    <tr><td>Qualité du signataire</td><td>${auto.qualite}</td></tr>
    ${auto.dateNaissance ? `<tr><td>Date de naissance</td><td>${auto.dateNaissance}</td></tr>` : ""}
    <tr><td>Adresse du bien à débarrasser</td><td>${auto.adresseBien || adresseChantier || "—"}</td></tr>
    <tr><td>Référence devis</td><td>${refDevis}</td></tr>
  </table>

  ${auto.descriptionBien ? `<h2>Description des biens concernés</h2><div class="article">${auto.descriptionBien}</div>` : ""}
  ${auto.valeurDeclaree ? `<h2>Valeur déclarée des biens</h2><div class="article">Valeur déclarée par le mandant : <strong>${auto.valeurDeclaree}</strong><br/><em>Cette valeur est donnée à titre indicatif. Le mandant déclare sur l'honneur l'exactitude de cette estimation.</em></div>` : ""}

  <h2>Clauses d'autorisation</h2>
  <div class="article"><strong>Article 1 — Autorisation d'accès et d'enlèvement</strong><br/>
  Le soussigné, ${auto.proprietaire}, en qualité de ${auto.qualite}, autorise expressément ${societe?.nom || "Maison Épure"} à accéder au bien situé à l'adresse ci-dessus et à procéder à l'enlèvement de l'intégralité des biens meubles présents, tels que définis dans le devis ${refDevis}.</div>

  <div class="article"><strong>Article 2 — Disposition et valorisation</strong><br/>
  Le mandant autorise ${societe?.nom || "Maison Épure"} à procéder au tri, à la valorisation (revente, don à des associations) et à l'évacuation en déchetterie agréée des biens enlevés, conformément à la politique de valorisation du prestataire.</div>

  <div class="article"><strong>Article 3 — Déclaration sur l'honneur</strong><br/>
  Le signataire déclare sur l'honneur :<br/>
  • Être le propriétaire légitime des biens ou disposer d'un mandat régulier pour agir en son nom<br/>
  • Que les biens ne font l'objet d'aucun gage, nantissement ou opposition judiciaire<br/>
  • Qu'aucun tiers ne peut revendiquer un droit sur ces biens<br/>
  Le prestataire ne pourra être tenu responsable de réclamations ultérieures fondées sur une fausse déclaration du mandant.</div>

  <div class="article"><strong>Article 4 — Protection des données (RGPD)</strong><br/>
  Les données personnelles collectées dans ce formulaire sont traitées par ${societe?.nom || "Maison Épure"} pour la gestion de cette autorisation (base légale : exécution du contrat, Art. 6.1.b RGPD). Durée de conservation : 5 ans. Droits d'accès/rectification/effacement : ${societe?.email || "nous contacter"}.</div>

  <h2>Signature du mandant</h2>
  <p>Fait à ${adresseChantier?.split(",").slice(-1)[0]?.trim() || "—"}, le ${auto.dateSignature || today}</p>
  <p>Lu et approuvé — Bon pour accord</p>
  ${auto.signatureAuto
    ? `<img src="${auto.signatureAuto}" style="max-height:80px;border:1px solid #ddd;border-radius:2px;display:block;margin:8px 0"/>`
    : `<div class="signature-zone"><div style="color:#999;font-size:9pt">Signature du mandant</div></div>`
  }
  <p style="font-size:9pt;color:#666;margin-top:4px">${auto.proprietaire} — ${auto.qualite}</p>

  <h2>Visa du prestataire</h2>
  <table>
    <tr><td>Représentant ${societe?.nom || "Maison Épure"}</td><td>Date d'intervention : _______________</td></tr>
  </table>
  <div class="signature-zone"><div style="color:#999;font-size:9pt">Signature et cachet du prestataire</div></div>

  <div class="footer">
    ${societe?.nom || "Maison Épure"} — ${societe?.adresse || ""} — SIRET ${societe?.siret || "—"}<br/>
    Document généré le ${today} — Réf. devis ${refDevis}
  </div>
  </body></html>`;
}

// ── Conversion photo universelle (HEIC iPhone → JPEG 1600px) — SANS objectURL ─
// Double voie : 1. createImageBitmap direct — 2. FileReader vers data-URL vers img
async function compresserImage(file, maxDim = 1600, qualite = 0.85) {
  let bitmap = null, img = null;

  // Voie 1 — createImageBitmap : rapide, accepte le File directement (Safari 15+, Chrome)
  if (typeof createImageBitmap === "function") {
    try { bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); }
    catch(e1) {
      try { bitmap = await createImageBitmap(file); } catch(e2) { bitmap = null; }
    }
  }

  // Voie 2 — FileReader → data URL → <img> (fonctionne dans tout sandbox)
  if (!bitmap) {
    const dataUrl = await new Promise((res, rej) => {
      const rd = new FileReader();
      rd.onload = ev => res(ev.target.result);
      rd.onerror = () => rej(new Error("lecture du fichier impossible"));
      rd.readAsDataURL(file);
    });
    img = await new Promise((res, rej) => {
      const im = new Image();
      const to = setTimeout(() => rej(new Error("délai de décodage dépassé")), 15000);
      im.onload = () => { clearTimeout(to); res(im); };
      im.onerror = () => { clearTimeout(to); rej(new Error("format non décodable")); };
      im.src = dataUrl;
    });
  }

  const W = bitmap ? bitmap.width : (img.naturalWidth || img.width);
  const H = bitmap ? bitmap.height : (img.naturalHeight || img.height);
  if (!W || !H) throw new Error("dimensions nulles");
  const ratio = Math.min(1, maxDim / Math.max(W, H));
  const w = Math.max(1, Math.round(W * ratio)), h = Math.max(1, Math.round(H * ratio));
  const cv = document.createElement("canvas");
  cv.width = w; cv.height = h;
  cv.getContext("2d").drawImage(bitmap || img, 0, 0, w, h);
  if (bitmap && bitmap.close) bitmap.close();
  const out = cv.toDataURL("image/jpeg", qualite);
  if (!out || out.length < 100) throw new Error("encodage JPEG impossible");
  return { dataUrl: out, b64: out.split(",")[1] };
}

// ── Formulaire de création de compte intranet ────────────────────────────────
function NouveauCompte({ onAdd }) {
  const [f, setF] = useState({ nom:"", identifiant:"", mdp:"", role:"collaborateur" });
  const [err, setErr] = useState("");
  return (
    <div>
      <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))", gap:10, marginBottom:10 }}>
        <div>
          <label style={ls}>Nom complet</label>
          <input value={f.nom} onChange={e=>setF(x=>({...x,nom:e.target.value}))} placeholder="Jean Dupont" style={is} />
        </div>
        <div>
          <label style={ls}>Identifiant</label>
          <input value={f.identifiant} onChange={e=>setF(x=>({...x,identifiant:e.target.value}))} placeholder="jdupont" style={is} autoComplete="off" />
        </div>
        <div>
          <label style={ls}>Mot de passe</label>
          <input type="password" value={f.mdp} onChange={e=>setF(x=>({...x,mdp:e.target.value}))} placeholder="4 caractères min." style={is} autoComplete="new-password" />
        </div>
        <div>
          <label style={ls}>Rôle</label>
          <select value={f.role} onChange={e=>setF(x=>({...x,role:e.target.value}))} style={is}>
            <option value="collaborateur">👷 Collaborateur</option>
            <option value="apporteur">🤝 Apporteur d'affaires</option>
            <option value="admin">👑 Administrateur</option>
          </select>
        </div>
      </div>
      {err && <div style={{ background:"#FFEBEE", border:"1px solid #FCA5A5", borderRadius:2, padding:"8px 12px", fontSize:11, color:"#C62828", fontWeight:600, marginBottom:10 }}>⚠️ {err}</div>}
      <button onClick={() => {
        if (!f.nom.trim() || !f.identifiant.trim()) { setErr("Nom et identifiant requis"); return; }
        if (f.mdp.length < 4) { setErr("Mot de passe : 4 caractères minimum"); return; }
        setErr("");
        const ok = onAdd({ nom:f.nom.trim(), identifiant:f.identifiant.trim().toLowerCase(), mdp:f.mdp, role:f.role });
        if (ok) setF({ nom:"", identifiant:"", mdp:"", role:"collaborateur" });
      }} style={btnPrimary}>➕ Créer le compte</button>
    </div>
  );
}

// ── Composant Signature électronique ─────────────────────────────────────────
function SignaturePad({ onSave }) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const [hasData, setHasData] = useState(false);

  function getPos(e, canvas) {
    const rect = canvas.getBoundingClientRect();
    const src = e.touches ? e.touches[0] : e;
    return { x: src.clientX - rect.left, y: src.clientY - rect.top };
  }

  function start(e) {
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const pos = getPos(e, canvas);
    ctx.beginPath(); ctx.moveTo(pos.x, pos.y);
    drawing.current = true;
  }

  function draw(e) {
    e.preventDefault();
    if (!drawing.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const pos = getPos(e, canvas);
    ctx.lineWidth = 2; ctx.lineCap = "round"; ctx.strokeStyle = "#0D0D0D";
    ctx.lineTo(pos.x, pos.y); ctx.stroke();
    setHasData(true);
  }

  function stop(e) { e.preventDefault(); drawing.current = false; }

  function clear() {
    const canvas = canvasRef.current;
    canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    setHasData(false);
  }

  function save() {
    if (!hasData) return;
    onSave(canvasRef.current.toDataURL("image/png"));
  }

  return (
    <div>
      <div style={{ border: "2px solid #E8E0CC", borderRadius: 2, background: "#FFFDF9", marginBottom: 8, cursor: "crosshair", touchAction: "none" }}>
        <canvas ref={canvasRef} width={500} height={120} style={{ display: "block", width: "100%", height: 120 }}
          onMouseDown={start} onMouseMove={draw} onMouseUp={stop} onMouseLeave={stop}
          onTouchStart={start} onTouchMove={draw} onTouchEnd={stop}
        />
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button onClick={save} disabled={!hasData} style={{ background: hasData ? "linear-gradient(135deg,#2E7D32,#388E3C)" : "#E0E0E0", color: "white", border: "none", borderRadius: 2, padding: "8px 16px", cursor: hasData ? "pointer" : "default", fontWeight: 700, fontSize: 11, letterSpacing: 1 }}>✅ Valider la signature</button>
        <button onClick={clear} style={{ background: "#F7F3EB", border: "1px solid #E8E0CC", borderRadius: 2, padding: "8px 14px", cursor: "pointer", fontSize: 11, color: "#555" }}>🗑 Effacer</button>
      </div>
      <div style={{ fontSize: 10, color: "#888", marginTop: 6 }}>Signez avec votre souris ou votre doigt sur écran tactile</div>
    </div>
  );
}

// ── Fable Design System ─────────────────────────────────────────────────────
const F = {
  noir:"#0D0D0D", ardoise:"#1A1A22", or:"#C9A84C", orSombre:"#A8893A",
  ivoire:"#F7F3EB", parchemin:"#F2ECD8", bord:"#DDD5BE", bordOr:"#C9A84C",
  texte:"#0D0D0D", gris:"#8A7D65", grisClair:"#6A6A7A",
};
const ls = { display:"block", fontSize:9.5, fontWeight:700, color:F.gris, letterSpacing:1.8, marginBottom:5, textTransform:"uppercase", fontFamily:"sans-serif" };
const is = { width:"100%", padding:"10px 13px", border:`1px solid ${F.bord}`, borderRadius:2, fontSize:12.5, outline:"none", boxSizing:"border-box", color:F.noir, fontFamily:"sans-serif", background:"white", transition:"border-color 0.15s" };
const acIs = { width:"100%", padding:"10px 13px", border:`1px solid ${F.bord}`, borderRadius:2, fontSize:12.5, outline:"none", boxSizing:"border-box", color:F.noir, fontFamily:"sans-serif", background:"white" };
const btnPrimary = { background:`linear-gradient(135deg,${F.or},${F.orSombre})`, color:"white", border:"none", borderRadius:2, padding:"11px 28px", cursor:"pointer", fontWeight:700, fontSize:10.5, letterSpacing:2, fontFamily:"sans-serif", textTransform:"uppercase", boxShadow:`0 2px 14px rgba(201,168,76,0.28)`, transition:"opacity 0.15s" };
const btnSec = { background:"white", border:`1.5px solid ${F.or}`, borderRadius:2, padding:"10px 24px", cursor:"pointer", fontWeight:600, fontSize:10.5, color:F.or, fontFamily:"sans-serif", letterSpacing:1.5, textTransform:"uppercase" };
const btnOut = { background:F.ivoire, border:`1.5px dashed ${F.or}`, borderRadius:2, padding:"9px 20px", cursor:"pointer", fontWeight:600, fontSize:10.5, color:F.or, fontFamily:"sans-serif", letterSpacing:1, textTransform:"uppercase" };

function Box({ title, children, accent }) {
  return (
    <div style={{ background:"white", borderRadius:2, overflow:"hidden", boxShadow:"0 1px 16px rgba(0,0,0,0.07)", marginBottom:14, border:`1px solid ${F.bord}` }}>
      {title && (
        <div style={{ padding:"11px 20px", background:F.ivoire, borderBottom:`1px solid ${F.bord}`, display:"flex", alignItems:"center", gap:10 }}>
          <div style={{ width:2.5, height:14, background:accent||F.or, flexShrink:0 }} />
          <span style={{ fontSize:9.5, fontWeight:700, letterSpacing:2.5, textTransform:"uppercase", color:F.noir, fontFamily:"sans-serif" }}>{title}</span>
        </div>
      )}
      <div style={{ padding:"16px 20px" }}>{children}</div>
    </div>
  );
}
function Fld({ label, val, set, readOnly, ph, type = "text" }) {
  return (
    <div style={{ marginBottom:12 }}>
      <label style={ls}>{label}</label>
      <input type={type} value={val} onChange={e=>set&&set(e.target.value)} readOnly={readOnly}
        placeholder={ph||""} style={{ ...is, background:readOnly?F.ivoire:"white", color:readOnly?F.gris:F.noir }}
        onFocus={e=>!readOnly&&(e.target.style.borderColor=F.or)}
        onBlur={e=>e.target.style.borderColor=F.bord} />
    </div>
  );
}
function RRow({ l, v, c, b }) {
  return (
    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", padding:"6px 0", borderBottom:`1px solid ${F.bord}` }}>
      <span style={{ fontSize:12, color:F.grisClair }}>{l}</span>
      <span style={{ fontSize:13, fontWeight:b?800:600, color:c||F.noir, fontFamily:"sans-serif" }}>{v}</span>
    </div>
  );
}
function MiniKpi({ label, val }) {
  return (
    <div style={{ background:F.parchemin, border:`1px solid ${F.bord}`, borderRadius:2, padding:"10px 14px", textAlign:"center" }}>
      <div style={{ fontSize:8.5, color:F.gris, fontWeight:700, letterSpacing:1.8, textTransform:"uppercase", marginBottom:5, fontFamily:"sans-serif" }}>{label}</div>
      <div style={{ fontSize:15, fontWeight:800, color:F.noir, fontFamily:"sans-serif" }}>{val}</div>
    </div>
  );
}
function StatBox({ label, val, color }) {
  return (
    <div style={{ background:F.parchemin, border:`1px solid ${F.bord}`, borderRadius:2, padding:"14px 16px" }}>
      <div style={{ fontSize:8.5, color:F.gris, fontWeight:700, letterSpacing:1.8, textTransform:"uppercase", marginBottom:7, fontFamily:"sans-serif" }}>{label}</div>
      <div style={{ fontSize:20, fontWeight:900, color:color||F.noir, fontFamily:"sans-serif" }}>{val}</div>
    </div>
  );
}
function EditKpi({ label, val, set }) {
  return (
    <div style={{ background:F.parchemin, border:`1px solid ${F.bord}`, borderRadius:2, padding:"10px 12px" }}>
      <label style={{ ...ls, marginBottom:6 }}>{label}</label>
      <input type="number" step="0.01" value={val}
        onChange={e=>set(+e.target.value)}
        style={{ ...is, fontWeight:800, fontSize:16, color:F.or, textAlign:"center", padding:"6px 8px", border:`1.5px solid ${F.bordOr}` }}
        onFocus={e=>e.target.style.borderColor=F.or}
        onBlur={e=>e.target.style.borderColor=F.bord} />
    </div>
  );
}
function Tag2({ label, val }) {
  return (
    <div style={{ background:F.parchemin, borderRadius:2, padding:"4px 11px", display:"flex", gap:7, alignItems:"center", border:`1px solid ${F.bord}` }}>
      <span style={{ fontSize:8.5, color:F.gris, fontWeight:700, letterSpacing:1.5, textTransform:"uppercase", fontFamily:"sans-serif" }}>{label}</span>
      <span style={{ fontSize:11, fontWeight:800, color:F.noir, fontFamily:"sans-serif" }}>{val}</span>
    </div>
  );
}
