"use client";

import { useMemo, useState } from "react";
import {
  LayoutDashboard, Users, Upload, Layers3, MessageSquareText, Send,
  CalendarClock, BarChart3, Settings, Search, Bell, Plus, ArrowUpRight,
  FileSpreadsheet, Smartphone, CheckCircle2, Clock3, ShieldCheck, Menu,
  ChevronRight, Download, X, CircleHelp
} from "lucide-react";
import * as XLSX from "xlsx";

type Contact = { name: string; phone: string; email?: string; consent?: string };
type Campaign = { name: string; audience: string; number: string; status: "Draft" | "Scheduled" | "Completed"; sent: number; total: number; date: string };

const initialCampaigns: Campaign[] = [
  { name: "December Product Update", audience: "Existing customers", number: "+880 17•• ••• 210", status: "Scheduled", sent: 0, total: 1250, date: "Dec 10, 2026" },
  { name: "Holiday Offer — VIP", audience: "VIP customers", number: "+880 18•• ••• 884", status: "Draft", sent: 0, total: 420, date: "Not scheduled" },
  { name: "Service Reminder", audience: "Active subscribers", number: "+880 19•• ••• 102", status: "Completed", sent: 1860, total: 1860, date: "Dec 05, 2026" }
];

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
  { section: "INSIGHTS", items: [
    { label: "Reports", icon: BarChart3 }
  ]},
  { section: "ADMIN", items: [
    { label: "Settings", icon: Settings }
  ]}
];

function HomeContent() {
  const [page, setPage] = useState("Overview");
  const [campaigns, setCampaigns] = useState(initialCampaigns);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [fileName, setFileName] = useState("");
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("Live sending is disabled. Connect a WhatsApp API provider and complete consent checks before activating campaigns.");
  const [campaignName, setCampaignName] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [createStatus, setCreateStatus] = useState("Draft");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const filteredContacts = useMemo(() => contacts.filter(c =>
    (c.name + " " + c.phone + " " + (c.email || "")).toLowerCase().includes(search.toLowerCase())
  ), [contacts, search]);

  async function importFile(file: File) {
    setSelectedFile(file);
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
        return {
          name: get(["name", "full name", "contact name"]),
          phone: get(["phone", "mobile", "number", "whatsapp", "phone number"]),
          email: get(["email", "e-mail"]),
          consent: get(["consent", "opt-in", "opt in", "permission"])
        };
      }).filter(c => c.phone);
      setContacts(previous => {
        const seen = new Set(previous.map(c => c.phone.replace(/\\D/g, "")));
        const fresh = mapped.filter(c => {
          const key = c.phone.replace(/\\D/g, "");
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        return [...previous, ...fresh];
      });
      setNotice(`Imported ${mapped.length} rows with phone numbers from ${file.name}. Review consent and phone formats before campaign use.`);
    } catch {
      setNotice("Could not read that file. Please upload a valid .xlsx, .xls or .csv file.");
    }
  }

  function createCampaign() {
    if (!campaignName.trim()) return;
    setCampaigns(previous => [{ name: campaignName.trim(), audience: "Select audience next", number: "No number selected", status: createStatus as Campaign["status"], sent: 0, total: 0, date: "Not scheduled" }, ...previous]);
    setCampaignName("");
    setShowCreate(false);
    setPage("Campaigns");
    setNotice("Campaign draft created. Add an approved template, opted-in audience and connected number before scheduling.");
  }

  const stats = [
    { label: "Total contacts", value: contacts.length.toLocaleString(), note: "Imported in this browser session", icon: Users },
    { label: "Campaigns", value: campaigns.length.toString(), note: "Drafts and scheduled campaigns", icon: Send },
    { label: "Messages delivered", value: "0", note: "Live provider not connected", icon: CheckCircle2 },
    { label: "Connected numbers", value: "0", note: "Provider setup required", icon: Smartphone }
  ];

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">W</div><div><div className="brand-name">Campaign Hub</div><div className="brand-sub">WHATSAPP OPERATIONS</div></div></div>
      {nav.map(group => <div key={group.section}><div className="nav-label">{group.section}</div>{group.items.map(item => {
        const Icon = item.icon;
        return <button key={item.label} className={`nav-item ${page === item.label ? "active" : ""}`} onClick={() => setPage(item.label)}><Icon size={16}/>{item.label}</button>;
      })}</div>)}
      <div className="sidebar-bottom"><div style={{display:"flex",alignItems:"center",gap:7,marginBottom:7}}><ShieldCheck size={14}/> Internal workspace</div>Prototype mode · No messages sent<br/>v0.1.0</div>
    </aside>
    <main className="main">
      <header className="topbar">
        <div className="breadcrumb">Workspace <ChevronRight size={12} style={{display:"inline",verticalAlign:"middle"}}/> <b>{page}</b></div>
        <div className="top-actions"><span className="status-pill">● Test mode</span><Bell size={17} color="#718078"/><div className="avatar">KP</div></div>
      </header>
      <div className="content">
        <div className="page-head">
          <div><div className="eyebrow">WORKSPACE / {page.toUpperCase()}</div><h1>{page === "Overview" ? "Good morning" : page}</h1><p className="subtitle">{page === "Overview" ? "Here’s what’s happening across your messaging workspace." : page === "Contacts" ? "Import, organize and review your opted-in contacts." : "Manage your WhatsApp campaign operations from one place."}</p></div>
          <button className="btn primary" onClick={() => {setShowCreate(true);}}><Plus size={15}/> New campaign</button>
        </div>

        <div className="notice"><CircleHelp size={14} style={{display:"inline",verticalAlign:"middle",marginRight:7}}/>{notice}</div>

        {page === "Overview" && <>
          <div className="stats">{stats.map(s => {const Icon=s.icon;return <div className="stat-card" key={s.label}><div className="stat-top"><span>{s.label}</span><span className="stat-icon"><Icon size={16}/></span></div><div className="stat-value">{s.value}</div><div className="stat-note">{s.note}</div></div>;})}</div>
          <div className="dashboard-grid">
            <section className="panel"><div className="panel-head"><div><div className="panel-title">Recent campaigns</div><div className="panel-desc">A snapshot of your campaign activity</div></div><button className="btn" onClick={()=>setPage("Campaigns")}>View all <ArrowUpRight size={13}/></button></div>
              <table className="table"><thead><tr><th>CAMPAIGN</th><th>STATUS</th><th>RECIPIENTS</th><th>DATE</th></tr></thead><tbody>{campaigns.slice(0,4).map((c,i)=><tr key={c.name+i}><td><b>{c.name}</b><div style={{color:"#839087",marginTop:4}}>{c.audience}</div></td><td><span className={`badge ${c.status.toLowerCase()}`}>{c.status}</span></td><td>{c.total.toLocaleString()}</td><td>{c.date}</td></tr>)}</tbody></table>
            </section>
            <section>
              <div className="panel"><div className="panel-head"><div><div className="panel-title">Quick actions</div><div className="panel-desc">Common workspace tasks</div></div></div>
                <div className="quick-grid">
                  <button className="quick-action" onClick={()=>setPage("Contacts")}><Upload size={17} color="#176b4b"/><strong>Import contacts</strong><span>Upload Excel or CSV</span></button>
                  <button className="quick-action" onClick={()=>setPage("WhatsApp Numbers")}><Smartphone size={17} color="#176b4b"/><strong>Connect number</strong><span>Configure provider</span></button>
                  <button className="quick-action" onClick={()=>setPage("Message Templates")}><MessageSquareText size={17} color="#176b4b"/><strong>Templates</strong><span>Review message formats</span></button>
                  <button className="quick-action" onClick={()=>setPage("Reports")}><BarChart3 size={17} color="#176b4b"/><strong>View reports</strong><span>Delivery performance</span></button>
                </div>
              </div>
              <div className="panel"><div className="panel-title">Workspace activity</div><div className="activity"><div className="activity-dot"/><div><strong>Workspace initialized</strong><small>Campaign Hub prototype is ready</small></div></div><div className="activity"><div className="activity-dot"/><div><strong>Safe test mode enabled</strong><small>Live sending remains disabled</small></div></div></div>
            </section>
          </div>
        </>}

        {page === "Contacts" && <section className="panel">
          <div className="panel-head"><div><div className="panel-title">Contact directory</div><div className="panel-desc">{contacts.length} contacts in this browser session</div></div><label className="btn primary" style={{cursor:"pointer"}}><Upload size={14}/> Import file<input type="file" accept=".xlsx,.xls,.csv" hidden onChange={e=>e.target.files?.[0]&&importFile(e.target.files[0])}/></label></div>
          <div className="dropzone"><FileSpreadsheet size={28} color="#398c65"/><strong>{fileName || "Import your contact list"}</strong><p>Excel (.xlsx, .xls) or CSV · Phone number column required</p><label className="btn" style={{marginTop:14,cursor:"pointer"}}>Choose file<input type="file" accept=".xlsx,.xls,.csv" hidden onChange={e=>e.target.files?.[0]&&importFile(e.target.files[0])}/></label></div>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,margin:"18px 0"}}><div style={{position:"relative",maxWidth:300,flex:1}}><Search size={14} style={{position:"absolute",left:11,top:11,color:"#839087"}}/><input placeholder="Search contacts..." value={search} onChange={e=>setSearch(e.target.value)} style={{width:"100%",padding:"10px 10px 10px 32px",border:"1px solid var(--line)",borderRadius:8,fontSize:12}}/></div><button className="btn" disabled={!contacts.length} onClick={()=>{const ws=XLSX.utils.json_to_sheet(contacts);const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,"Contacts");XLSX.writeFile(wb,"campaign-hub-contacts.xlsx");}}><Download size={13}/> Export</button></div>
          {filteredContacts.length ? <table className="table"><thead><tr><th>NAME</th><th>PHONE</th><th>EMAIL</th><th>CONSENT FIELD</th></tr></thead><tbody>{filteredContacts.slice(0,100).map((c,i)=><tr key={c.phone+i}><td>{c.name || "—"}</td><td>{c.phone}</td><td>{c.email || "—"}</td><td>{c.consent || "Not provided"}</td></tr>)}</tbody></table> : <div className="empty">No contacts imported yet. Upload an Excel or CSV file to get started.</div>}
          <p className="panel-desc" style={{marginTop:12}}>Only the first 100 records are shown. Imported records are held in page memory only; connect Firestore persistence to store them.</p>
        </section>}

        {page === "Campaigns" && <section className="panel"><div className="panel-head"><div><div className="panel-title">All campaigns</div><div className="panel-desc">Create and monitor outbound campaign drafts</div></div><button className="btn primary" onClick={()=>setShowCreate(true)}><Plus size={14}/> New campaign</button></div><table className="table"><thead><tr><th>CAMPAIGN</th><th>AUDIENCE</th><th>STATUS</th><th>RECIPIENTS</th><th>DATE</th></tr></thead><tbody>{campaigns.map((c,i)=><tr key={c.name+i}><td><b>{c.name}</b></td><td>{c.audience}</td><td><span className={`badge ${c.status.toLowerCase()}`}>{c.status}</span></td><td>{c.total.toLocaleString()}</td><td>{c.date}</td></tr>)}</tbody></table></section>}

        {page === "WhatsApp Numbers" && <section className="panel"><div className="panel-head"><div><div className="panel-title">WhatsApp sender numbers</div><div className="panel-desc">Manage provider connections and sender health</div></div><button className="btn" disabled><Plus size={14}/> Add number</button></div><div className="empty"><Smartphone size={30} style={{margin:"0 auto 10px"}}/><b>No sender numbers connected</b><p>Choose a supported WhatsApp Business API provider, then configure credentials in your deployment environment.</p></div><div className="notice">Do not add personal WhatsApp session automation or unofficial browser-based senders. Use an authorized WhatsApp Business Platform provider.</div></section>}

        {page === "Message Templates" && <section className="panel"><div className="panel-head"><div><div className="panel-title">Message templates</div><div className="panel-desc">Approved templates are required for business-initiated messages outside the customer service window.</div></div><button className="btn" disabled><Plus size={14}/> Add template</button></div><div className="empty"><MessageSquareText size={30} style={{margin:"0 auto 10px"}}/><b>No templates synced</b><p>Connect your provider to sync approved WhatsApp templates.</p></div></section>}

        {page === "Schedule" && <section className="panel"><div className="panel-title">Campaign schedule</div><div className="panel-desc">Scheduled drafts will appear here after scheduling is connected.</div><div className="empty"><CalendarClock size={30} style={{margin:"0 auto 10px"}}/>No campaigns scheduled from this workspace yet.</div></section>}

        {page === "Reports" && <section className="panel"><div className="panel-title">Delivery reports</div><div className="panel-desc">Delivery analytics become available after provider webhooks are configured.</div><div className="stats" style={{marginTop:20}}>{["Sent","Delivered","Read","Failed"].map(x=><div className="stat-card" key={x}><div className="stat-top">{x}</div><div className="stat-value">0</div><div className="stat-note">No live message data</div></div>)}</div></section>}

        {page === "Contact Groups" && <section className="panel"><div className="panel-title">Contact groups</div><div className="empty">Create groups after importing contacts. Group membership and persistent storage will be enabled with the database integration.</div></section>}
        {page === "Settings" && <section className="panel"><div className="panel-title">Workspace settings</div><div className="notice" style={{marginTop:15}}>This repository is configured as a frontend prototype. Before production, add authentication, a persistent database, provider webhook verification, role permissions and a durable background sender.</div><div className="activity"><div><strong>Environment</strong><small>Vercel-ready · Next.js application</small></div></div><div className="activity"><div><strong>Message mode</strong><small>Mock / disabled by default</small></div></div><div className="activity"><div><strong>Daily target</strong><small>10,000 messages/day — requires provider capacity and a durable worker service</small></div></div></section>}
      </div>
    </main>
    {showCreate && <div style={{position:"fixed",inset:0,background:"#10251e88",display:"grid",placeItems:"center",padding:18,zIndex:10}}><div className="panel" style={{width:"min(460px,100%)",boxShadow:"0 20px 70px #10251e33"}}><div className="panel-head"><div className="panel-title">Create campaign</div><button className="btn" onClick={()=>setShowCreate(false)}><X size={14}/></button></div><div className="field"><label>Campaign name</label><input autoFocus placeholder="e.g. December customer update" value={campaignName} onChange={e=>setCampaignName(e.target.value)}/></div><div className="field"><label>Starting status</label><select value={createStatus} onChange={e=>setCreateStatus(e.target.value)}><option>Draft</option><option>Scheduled</option></select></div><div className="notice">This creates a local draft only. No WhatsApp messages are sent.</div><div style={{display:"flex",justifyContent:"flex-end",gap:9}}><button className="btn" onClick={()=>setShowCreate(false)}>Cancel</button><button className="btn primary" disabled={!campaignName.trim()} onClick={createCampaign}>Create draft</button></div></div></div>}
  </div>;
}


import { AuthGate } from "@/components/auth-gate";

export default function Home() {
  return <AuthGate><HomeContent /></AuthGate>;
}
