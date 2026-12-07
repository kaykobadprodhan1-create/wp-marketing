"use client";

import { useEffect, useMemo, useState } from "react";
import {
  LayoutDashboard, Users, Upload, Layers3, MessageSquareText, Send,
  CalendarClock, BarChart3, Settings, Search, Bell, Plus, ArrowUpRight,
  FileSpreadsheet, Smartphone, CheckCircle2, ShieldCheck, ChevronRight,
  Download, X, CircleHelp, Trash2, RefreshCw, Database
} from "lucide-react";
import * as XLSX from "xlsx";
import {
  addDoc, arrayUnion, collection, deleteDoc, doc, onSnapshot,
  serverTimestamp, setDoc, writeBatch
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase/client";

type Contact = {
  id: string; name: string; phone: string; normalizedPhone?: string;
  email?: string; consentRaw?: string; consentStatus?: string; groupIds?: string[];
};
type Campaign = {
  id: string; name: string; audienceGroupId?: string; audienceName: string;
  status: "Draft" | "Scheduled" | "Completed"; recipientCount: number;
  createdAt?: { toMillis?: () => number };
};
type ContactGroup = { id: string; name: string; description?: string; createdAt?: unknown };

const nav = [
  { section: "WORKSPACE", items: [
    { label: "Overview", icon: LayoutDashboard },
    { label: "Campaigns", icon: Send },
    { label: "Contacts", icon: Users },
    { label: "Contact Groups", icon: Layers3 }
  ]},
  { section: "MESSAGING", items: [
    { label: "WhatsApp Numbers", icon: Smartphone },
    { label: "Message Templates", icon: MessageSquareText },
    { label: "Schedule", icon: CalendarClock }
  ]},
  { section: "INSIGHTS", items: [{ label: "Reports", icon: BarChart3 }]},
  { section: "ADMIN", items: [{ label: "Settings", icon: Settings }]}
];

function normalizePhone(value: string) {
  const trimmed = value.trim();
  const digits = trimmed.replace(/\\D/g, "");
  if (!digits) return "";
  if (trimmed.startsWith("+")) return "+" + digits;
  if (trimmed.startsWith("00")) return "+" + digits.slice(2);
  if (digits.startsWith("880") && digits.length >= 12) return "+" + digits;
  // Bangladesh local mobile numbers are normalized to +880.
  if (digits.length === 11 && digits.startsWith("01")) return "+880" + digits.slice(1);
  return "";
}

function HomeContent() {
  const [page, setPage] = useState("Overview");
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [groups, setGroups] = useState<ContactGroup[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [fileName, setFileName] = useState("");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("Firebase database connected. Live WhatsApp sending is disabled until an official provider is configured.");
  const [campaignName, setCampaignName] = useState("");
  const [campaignGroupId, setCampaignGroupId] = useState("");
  const [showCreateCampaign, setShowCreateCampaign] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupDescription, setGroupDescription] = useState("");
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [importGroupId, setImportGroupId] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      setLoadingData(false);
      setNotice("Your sign-in session is not ready. Refresh the page or sign in again.");
      return;
    }
    const unsubContacts = onSnapshot(collection(db, "contacts"), snapshot => {
      setContacts(snapshot.docs.map(item => ({ id: item.id, ...item.data() } as Contact)));
      setLoadingData(false);
    }, error => {
      setLoadingData(false);
      setNotice("Could not load contacts: " + error.message);
    });
    const unsubCampaigns = onSnapshot(collection(db, "campaigns"), snapshot => {
      const rows = snapshot.docs.map(item => ({ id: item.id, ...item.data() } as Campaign));
      rows.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      setCampaigns(rows);
    }, error => setNotice("Could not load campaigns: " + error.message));
    const unsubGroups = onSnapshot(collection(db, "contactGroups"), snapshot => {
      const rows = snapshot.docs.map(item => ({ id: item.id, ...item.data() } as ContactGroup));
      rows.sort((a, b) => a.name.localeCompare(b.name));
      setGroups(rows);
    }, error => setNotice("Could not load contact groups: " + error.message));
    return () => { unsubContacts(); unsubCampaigns(); unsubGroups(); };
  }, []);

  const filteredContacts = useMemo(() => contacts.filter(c =>
    (c.name + " " + c.phone + " " + (c.email || "")).toLowerCase().includes(search.toLowerCase())
  ), [contacts, search]);

  const getGroupName = (id?: string) => groups.find(g => g.id === id)?.name || "All contacts";

  async function importFile(file: File) {
    const uid = auth.currentUser?.uid;
    if (!uid) { setNotice("Please sign in again before importing contacts."); return; }
    setBusy(true);
    setFileName(file.name);
    try {
      const data = await file.arrayBuffer();
      const workbook = XLSX.read(data, { type: "array" });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
      const mapped = rows.map(row => {
        const entries = Object.entries(row);
        const get = (keys: string[]) => {
          const item = entries.find(([key]) => keys.includes(key.trim().toLowerCase()));
          return item ? String(item[1]).trim() : "";
        };
        const phone = get(["phone", "mobile", "number", "whatsapp", "phone number"]);
        const normalizedPhone = normalizePhone(phone);
        const digits = phone.replace(/\\D/g, "");
        return {
          id: "p_" + (normalizedPhone ? normalizedPhone.replace(/\\D/g, "") : digits),
          name: get(["name", "full name", "contact name"]),
          phone,
          normalizedPhone,
          email: get(["email", "e-mail"]),
          consentRaw: get(["consent", "opt-in", "opt in", "permission"])
        };
      }).filter(c => c.phone && c.id !== "p_");
      if (!mapped.length) {
        setNotice("No usable phone numbers were found. Use a column named Phone, Mobile, Number or WhatsApp.");
        return;
      }
      let batch = writeBatch(db);
      let operations = 0;
      let saved = 0;
      for (const contact of mapped) {
        const ref = doc(db, "contacts", contact.id);
        const record: Record<string, unknown> = {
          name: contact.name,
          phone: contact.phone,
          normalizedPhone: contact.normalizedPhone || null,
          email: contact.email,
          consentRaw: contact.consentRaw,
          consentStatus: "unverified",
          sourceFile: file.name,
          importedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
          createdBy: uid
        };
        if (importGroupId) record.groupIds = arrayUnion(importGroupId);
        batch.set(ref, record, { merge: true });
        operations++;
        saved++;
        if (operations >= 450) {
          await batch.commit();
          batch = writeBatch(db);
          operations = 0;
        }
      }
      if (operations) await batch.commit();
      setNotice(`Saved ${saved.toLocaleString()} contacts from ${file.name} to Firestore. Consent is marked unverified until evidence is checked.`);
      setPage("Contacts");
    } catch (error) {
      setNotice("Import failed: " + (error instanceof Error ? error.message : "Please check your file and Firestore permissions."));
    } finally {
      setBusy(false);
    }
  }

  async function createGroup() {
    const uid = auth.currentUser?.uid;
    if (!uid || !groupName.trim()) return;
    setBusy(true);
    try {
      await addDoc(collection(db, "contactGroups"), {
        name: groupName.trim(),
        description: groupDescription.trim(),
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      setGroupName("");
      setGroupDescription("");
      setShowCreateGroup(false);
      setNotice("Contact group saved to Firestore.");
    } catch (error) {
      setNotice("Could not create group: " + (error instanceof Error ? error.message : "Check your permissions."));
    } finally { setBusy(false); }
  }

  async function createCampaign() {
    const uid = auth.currentUser?.uid;
    if (!uid || !campaignName.trim()) return;
    const selectedGroup = groups.find(g => g.id === campaignGroupId);
    setBusy(true);
    try {
      await addDoc(collection(db, "campaigns"), {
        name: campaignName.trim(),
        audienceGroupId: campaignGroupId || null,
        audienceName: selectedGroup?.name || "All contacts",
        status: "Draft",
        recipientCount: campaignGroupId
          ? contacts.filter(c => c.groupIds?.includes(campaignGroupId)).length
          : contacts.length,
        createdBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      setCampaignName("");
      setCampaignGroupId("");
      setShowCreateCampaign(false);
      setPage("Campaigns");
      setNotice("Campaign draft saved to Firestore. No messages have been sent.");
    } catch (error) {
      setNotice("Could not save campaign: " + (error instanceof Error ? error.message : "Check your permissions."));
    } finally { setBusy(false); }
  }

  async function deleteCampaign(id: string) {
    if (!confirm("Delete this campaign draft? This cannot be undone.")) return;
    try {
      await deleteDoc(doc(db, "campaigns", id));
      setNotice("Campaign draft deleted.");
    } catch (error) { setNotice("Could not delete campaign: " + (error instanceof Error ? error.message : "Check permissions.")); }
  }

  async function deleteContact(id: string) {
    if (!confirm("Delete this contact from the workspace?")) return;
    try {
      await deleteDoc(doc(db, "contacts", id));
      setNotice("Contact deleted from Firestore.");
    } catch (error) { setNotice("Could not delete contact: " + (error instanceof Error ? error.message : "Check permissions.")); }
  }

  const stats = [
    { label: "Total contacts", value: contacts.length.toLocaleString(), note: "Saved in Firestore", icon: Users },
    { label: "Campaign drafts", value: campaigns.length.toString(), note: "Saved in Firestore", icon: Send },
    { label: "Contact groups", value: groups.length.toString(), note: "Saved in Firestore", icon: Layers3 },
    { label: "Connected numbers", value: "0", note: "Provider setup required", icon: Smartphone }
  ];

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">W</div><div><div className="brand-name">Campaign Hub</div><div className="brand-sub">WHATSAPP OPERATIONS</div></div></div>
      {nav.map(group => <div key={group.section}><div className="nav-label">{group.section}</div>{group.items.map(item => {
        const Icon = item.icon;
        return <button key={item.label} className={`nav-item ${page === item.label ? "active" : ""}`} onClick={() => setPage(item.label)}><Icon size={16}/>{item.label}</button>;
      })}</div>)}
      <div className="sidebar-bottom"><div style={{display:"flex",alignItems:"center",gap:7,marginBottom:7}}><ShieldCheck size={14}/> Internal workspace</div>Firebase connected · Live sending disabled<br/>Phase 1 database integration</div>
    </aside>
    <main className="main">
      <header className="topbar">
        <div className="breadcrumb">Workspace <ChevronRight size={12} style={{display:"inline",verticalAlign:"middle"}}/> <b>{page}</b></div>
        <div className="top-actions"><span className="status-pill">● Database connected</span><Bell size={17} color="#718078"/><div className="avatar">KP</div></div>
      </header>
      <div className="content">
        <div className="page-head">
          <div><div className="eyebrow">WORKSPACE / {page.toUpperCase()}</div><h1>{page === "Overview" ? "Good morning" : page}</h1><p className="subtitle">{page === "Overview" ? "Your workspace data is now loaded from Firebase." : page === "Contacts" ? "Import, organize and review your saved contacts." : "Manage your WhatsApp campaign operations from one place."}</p></div>
          <button className="btn primary" onClick={() => setShowCreateCampaign(true)}><Plus size={15}/> New campaign</button>
        </div>

        <div className="notice"><CircleHelp size={14} style={{display:"inline",verticalAlign:"middle",marginRight:7}}/>{notice}</div>

        {page === "Overview" && <>
          <div className="stats">{stats.map(s => {const Icon=s.icon;return <div className="stat-card" key={s.label}><div className="stat-top"><span>{s.label}</span><span className="stat-icon"><Icon size={16}/></span></div><div className="stat-value">{loadingData ? "…" : s.value}</div><div className="stat-note">{s.note}</div></div>;})}</div>
          <div className="dashboard-grid">
            <section className="panel"><div className="panel-head"><div><div className="panel-title">Recent campaigns</div><div className="panel-desc">Campaign drafts stored in Firestore</div></div><button className="btn" onClick={()=>setPage("Campaigns")}>View all <ArrowUpRight size={13}/></button></div>
              {campaigns.length ? <table className="table"><thead><tr><th>CAMPAIGN</th><th>STATUS</th><th>AUDIENCE</th></tr></thead><tbody>{campaigns.slice(0,5).map(c=><tr key={c.id}><td><b>{c.name}</b></td><td><span className="badge draft">{c.status}</span></td><td>{c.audienceName} · {c.recipientCount}</td></tr>)}</tbody></table> : <div className="empty">No saved campaigns yet. Create your first campaign draft.</div>}
            </section>
            <section>
              <div className="panel"><div className="panel-head"><div><div className="panel-title">Quick actions</div><div className="panel-desc">Common workspace tasks</div></div></div>
                <div className="quick-grid">
                  <button className="quick-action" onClick={()=>setPage("Contacts")}><Upload size={17} color="#176b4b"/><strong>Import contacts</strong><span>Upload Excel or CSV</span></button>
                  <button className="quick-action" onClick={()=>setPage("Contact Groups")}><Layers3 size={17} color="#176b4b"/><strong>Contact groups</strong><span>Organize audiences</span></button>
                  <button className="quick-action" onClick={()=>setPage("WhatsApp Numbers")}><Smartphone size={17} color="#176b4b"/><strong>Connect number</strong><span>Configure provider</span></button>
                  <button className="quick-action" onClick={()=>setPage("Reports")}><BarChart3 size={17} color="#176b4b"/><strong>View reports</strong><span>Delivery performance</span></button>
                </div>
              </div>
              <div className="panel"><div className="panel-title">Database status</div><div className="activity"><div className="activity-dot"/><div><strong>Firestore real-time sync active</strong><small>Contacts, groups and campaigns subscribe to live updates</small></div></div><div className="activity"><div className="activity-dot"/><div><strong>Safe sending mode</strong><small>No WhatsApp messages are sent in Phase 1</small></div></div></div>
            </section>
          </div>
        </>}

        {page === "Contacts" && <section className="panel">
          <div className="panel-head"><div><div className="panel-title">Contact directory</div><div className="panel-desc">{contacts.length.toLocaleString()} contacts saved in Firestore</div></div><label className="btn primary" style={{cursor:"pointer",opacity:busy?.55:1}}><Upload size={14}/>{busy ? "Importing…" : "Import file"}<input type="file" accept=".xlsx,.xls,.csv" hidden disabled={busy} onChange={e=>e.target.files?.[0]&&importFile(e.target.files[0])}/></label></div>
          <div className="dropzone"><FileSpreadsheet size={28} color="#398c65"/><strong>{fileName || "Import your contact list"}</strong><p>Excel (.xlsx, .xls) or CSV · Phone number column required</p><div className="field" style={{maxWidth:300,margin:"14px auto 0",textAlign:"left"}}><label>Assign imported contacts to group (optional)</label><select value={importGroupId} onChange={e=>setImportGroupId(e.target.value)}><option value="">No group / All contacts</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name}</option>)}</select></div><label className="btn" style={{marginTop:4,cursor:"pointer"}}><Upload size={13}/> Choose file<input type="file" accept=".xlsx,.xls,.csv" hidden disabled={busy} onChange={e=>e.target.files?.[0]&&importFile(e.target.files[0])}/></label></div>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,margin:"18px 0"}}><div style={{position:"relative",maxWidth:300,flex:1}}><Search size={14} style={{position:"absolute",left:11,top:11,color:"#839087"}}/><input placeholder="Search contacts..." value={search} onChange={e=>setSearch(e.target.value)} style={{width:"100%",padding:"10px 10px 10px 32px",border:"1px solid var(--line)",borderRadius:8,fontSize:12}}/></div><button className="btn" disabled={!contacts.length} onClick={()=>{const ws=XLSX.utils.json_to_sheet(contacts.map(({id,...rest})=>rest));const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"Contacts");XLSX.writeFile(wb,"campaign-hub-contacts.xlsx");}}><Download size={13}/> Export</button></div>
          {filteredContacts.length ? <div style={{overflowX:"auto"}}><table className="table"><thead><tr><th>NAME</th><th>PHONE</th><th>EMAIL</th><th>GROUP</th><th>CONSENT</th><th></th></tr></thead><tbody>{filteredContacts.slice(0,200).map(c=><tr key={c.id}><td>{c.name || "—"}</td><td>{c.normalizedPhone || c.phone}</td><td>{c.email || "—"}</td><td>{c.groupIds?.length ? c.groupIds.map(id=>getGroupName(id)).join(", ") : "All contacts"}</td><td><span className="badge draft">{c.consentStatus || "unverified"}</span></td><td><button className="btn" title="Delete contact" onClick={()=>deleteContact(c.id)}><Trash2 size={13}/></button></td></tr>)}</tbody></table></div> : <div className="empty">{loadingData ? "Loading contacts…" : "No contacts saved yet. Upload an Excel or CSV file to get started."}</div>}
          <p className="panel-desc" style={{marginTop:12}}>Showing up to 200 records. Contacts are saved to Firestore. Imported consent details are retained as supplied but marked unverified; do not message a contact until valid opt-in is confirmed.</p>
        </section>}

        {page === "Campaigns" && <section className="panel"><div className="panel-head"><div><div className="panel-title">All campaigns</div><div className="panel-desc">{campaigns.length} campaign records saved in Firestore</div></div><button className="btn primary" onClick={()=>setShowCreateCampaign(true)}><Plus size={14}/> New campaign</button></div>{campaigns.length ? <div style={{overflowX:"auto"}}><table className="table"><thead><tr><th>CAMPAIGN</th><th>AUDIENCE</th><th>STATUS</th><th>RECIPIENTS</th><th></th></tr></thead><tbody>{campaigns.map(c=><tr key={c.id}><td><b>{c.name}</b></td><td>{c.audienceName}</td><td><span className="badge draft">{c.status}</span></td><td>{c.recipientCount.toLocaleString()}</td><td><button className="btn" onClick={()=>deleteCampaign(c.id)}><Trash2 size={13}/> Delete</button></td></tr>)}</tbody></table></div> : <div className="empty">No campaigns saved yet. Create your first draft.</div>}</section>}

        {page === "Contact Groups" && <section className="panel"><div className="panel-head"><div><div className="panel-title">Contact groups</div><div className="panel-desc">Create reusable audience groups and assign contacts during import.</div></div><button className="btn primary" onClick={()=>setShowCreateGroup(true)}><Plus size={14}/> New group</button></div>{groups.length ? <table className="table"><thead><tr><th>GROUP NAME</th><th>DESCRIPTION</th><th>CONTACTS</th></tr></thead><tbody>{groups.map(g=><tr key={g.id}><td><b>{g.name}</b></td><td>{g.description || "—"}</td><td>{contacts.filter(c=>c.groupIds?.includes(g.id)).length.toLocaleString()}</td></tr>)}</tbody></table> : <div className="empty">No contact groups yet. Create a group, then select it when importing contacts.</div>}</section>}

        {page === "WhatsApp Numbers" && <section className="panel"><div className="panel-head"><div><div className="panel-title">WhatsApp sender numbers</div><div className="panel-desc">Manage provider connections and sender health</div></div><button className="btn" disabled><Plus size={14}/> Add number</button></div><div className="empty"><Smartphone size={30} style={{margin:"0 auto 10px"}}/><b>No sender numbers connected</b><p>Choose a supported WhatsApp Business API provider, then configure credentials securely on the server.</p></div><div className="notice">Use only an authorized WhatsApp Business Platform provider. Do not use unofficial WhatsApp Web automation.</div></section>}
        {page === "Message Templates" && <section className="panel"><div className="panel-title">Message templates</div><div className="panel-desc">Approved templates are required for business-initiated messages outside the customer service window.</div><div className="empty"><MessageSquareText size={30} style={{margin:"0 auto 10px"}}/><b>No templates synced</b><p>Provider integration is a later phase.</p></div></section>}
        {page === "Schedule" && <section className="panel"><div className="panel-title">Campaign schedule</div><div className="panel-desc">Campaign scheduling and queue processing will be added after the database layer.</div><div className="empty"><CalendarClock size={30} style={{margin:"0 auto 10px"}}/>No campaigns scheduled.</div></section>}
        {page === "Reports" && <section className="panel"><div className="panel-title">Delivery reports</div><div className="panel-desc">Delivery analytics become available after provider webhooks are configured.</div><div className="stats" style={{marginTop:20}}>{["Sent","Delivered","Read","Failed"].map(x=><div className="stat-card" key={x}><div className="stat-top">{x}</div><div className="stat-value">0</div><div className="stat-note">No live message data</div></div>)}</div></section>}
        {page === "Settings" && <section className="panel"><div className="panel-title">Workspace settings</div><div className="notice" style={{marginTop:15}}>Phase 1 connects contacts, groups and campaign drafts to Firestore. Provider credentials, webhooks and background sending are not configured yet.</div><div className="activity"><Database size={16}/><div><strong>Cloud Firestore</strong><small>Real-time database connected</small></div></div><div className="activity"><ShieldCheck size={16}/><div><strong>Workspace permissions</strong><small>Controlled by your published Firestore security rules</small></div></div></section>}
      </div>
    </main>

    {showCreateCampaign && <div style={{position:"fixed",inset:0,background:"#10251e88",display:"grid",placeItems:"center",padding:18,zIndex:10}}><div className="panel" style={{width:"min(460px,100%)",boxShadow:"0 20px 70px #10251e33"}}><div className="panel-head"><div className="panel-title">Create campaign draft</div><button className="btn" onClick={()=>setShowCreateCampaign(false)}><X size={14}/></button></div><div className="field"><label>Campaign name</label><input autoFocus placeholder="e.g. December customer update" value={campaignName} onChange={e=>setCampaignName(e.target.value)}/></div><div className="field"><label>Audience group</label><select value={campaignGroupId} onChange={e=>setCampaignGroupId(e.target.value)}><option value="">All contacts ({contacts.length})</option>{groups.map(g=><option key={g.id} value={g.id}>{g.name} ({contacts.filter(c=>c.groupIds?.includes(g.id)).length})</option>)}</select></div><div className="notice">This saves a draft in Firestore only. It does not send WhatsApp messages. Only contacts with verified opt-in may be used in a future sending phase.</div><div style={{display:"flex",justifyContent:"flex-end",gap:9}}><button className="btn" onClick={()=>setShowCreateCampaign(false)}>Cancel</button><button className="btn primary" disabled={!campaignName.trim()||busy} onClick={createCampaign}>{busy ? "Saving…" : "Save draft"}</button></div></div></div>}

    {showCreateGroup && <div style={{position:"fixed",inset:0,background:"#10251e88",display:"grid",placeItems:"center",padding:18,zIndex:10}}><div className="panel" style={{width:"min(460px,100%)",boxShadow:"0 20px 70px #10251e33"}}><div className="panel-head"><div className="panel-title">Create contact group</div><button className="btn" onClick={()=>setShowCreateGroup(false)}><X size={14}/></button></div><div className="field"><label>Group name</label><input autoFocus placeholder="e.g. VIP customers" value={groupName} onChange={e=>setGroupName(e.target.value)}/></div><div className="field"><label>Description (optional)</label><input placeholder="Describe this audience" value={groupDescription} onChange={e=>setGroupDescription(e.target.value)}/></div><div style={{display:"flex",justifyContent:"flex-end",gap:9}}><button className="btn" onClick={()=>setShowCreateGroup(false)}>Cancel</button><button className="btn primary" disabled={!groupName.trim()||busy} onClick={createGroup}>{busy ? "Saving…" : "Save group"}</button></div></div></div>}
  </div>;
}

import { AuthGate } from "@/components/auth-gate";

export default function Home() {
  return <AuthGate><HomeContent /></AuthGate>;
}
