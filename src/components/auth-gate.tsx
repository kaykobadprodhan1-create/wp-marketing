"use client";

import { FormEvent, ReactNode, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function AuthGate({children}:{children:ReactNode}) {
  const supabase = useMemo(() => {
    try { return createClient(); } catch { return null; }
  }, []);
  const [loading,setLoading]=useState(true);
  const [user,setUser]=useState<any>(null);
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [mode,setMode]=useState<"signin"|"signup">("signin");
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [role,setRole]=useState("operator");

  useEffect(()=>{
    if(!supabase){setLoading(false);return;}
    supabase.auth.getSession().then(({data})=>{setUser(data.session?.user||null);setLoading(false);});
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,session)=>{
      setUser(session?.user||null);setLoading(false);
    });
    return ()=>subscription.unsubscribe();
  },[supabase]);

  useEffect(()=>{
    if(!supabase||!user)return;
    supabase.from("profiles").select("role").eq("id",user.id).single()
      .then(({data})=>{if(data?.role)setRole(data.role);});
  },[supabase,user]);

  async function submit(e:FormEvent){
    e.preventDefault();setError("");setMessage("");
    if(!supabase){setError("Supabase is not configured. Add the project URL and public anon/publishable key in Vercel.");return;}
    const result=mode==="signin"
      ? await supabase.auth.signInWithPassword({email,password})
      : await supabase.auth.signUp({email,password});
    if(result.error)setError(result.error.message);
    else if(mode==="signup"&&!result.data.session)setMessage("Account created. Check your email to confirm it, then sign in.");
  }

  if(loading)return <div className="auth-screen"><div className="auth-card">Loading secure workspace…</div></div>;
  if(!user)return <div className="auth-screen"><div className="auth-card">
    <div className="brand-mark">W</div><h1>Campaign Hub</h1><p>Sign in to your internal WhatsApp workspace.</p>
    {!supabase&&<div className="notice">Add Supabase environment variables in Vercel, then redeploy to activate authentication.</div>}
    <form onSubmit={submit}>
      <div className="field"><label>Email address</label><input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@company.com"/></div>
      <div className="field"><label>Password</label><input type="password" required minLength={8} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/></div>
      {error&&<div className="notice auth-error">{error}</div>}{message&&<div className="notice">{message}</div>}
      <button className="btn primary auth-submit" type="submit">{mode==="signin"?"Sign in":"Create account"}</button>
    </form>
    <button className="auth-switch" onClick={()=>{setMode(mode==="signin"?"signup":"signin");setError("");setMessage("");}}>{mode==="signin"?"Need an account? Create one":"Already registered? Sign in"}</button>
    <small>New accounts are assigned the Operator role. A trusted administrator must promote the first admin in Supabase.</small>
  </div></div>;

  return <div className="auth-workspace">
    <div className="auth-userbar"><span>{user.email} · {role.replace("_"," ")}</span><button className="btn" onClick={()=>supabase?.auth.signOut()}>Sign out</button></div>
    {children}
  </div>;
}
