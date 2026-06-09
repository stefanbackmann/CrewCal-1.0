import { useState, useMemo, useRef, useCallback } from "react";

const C = {
  navy:"#0B1F3A", ocean:"#1A3D6E", steel:"#2C5F8A", sky:"#3D8FBF",
  foam:"#7EC8E3", coral:"#E07A5F", amber:"#E8A838", green:"#3A8C5C",
  white:"#F8FAFC", muted:"#8BA7C2", danger:"#C0392B", warn:"#D4841A",
  purple:"#6B5CA5", teal:"#2A7F7F", dark:"#060F1E", pink:"#C06080",
};

// Departments and positions — managed dynamically by admin
const SEED_DEPARTMENTS = [
  {id:"d1", name:"Deck",    icon:"🧭", color:"#3D8FBF",
   positions:["Captain","Chief Officer","First Mate","Second Mate","Third Mate","Deck Officer","Able Seaman","Ordinary Seaman","Bosun"]},
  {id:"d2", name:"Engine",  icon:"⚙️",  color:"#A07840",
   positions:["Chief Engineer","Second Engineer","Third Engineer","Fourth Engineer","Engineer","Electrician","Motorman","Wiper"]},
  {id:"d3", name:"Catering",icon:"🍽️", color:"#7B68A8",
   positions:["Chief Steward","Steward","Cook","Messman","Galley Assistant"]},
  {id:"d4", name:"Bridge",  icon:"📡", color:"#2A7F7F",
   positions:["Master","Pilot","Navigator"]},
  {id:"d5", name:"Safety",  icon:"🦺", color:"#E07A5F",
   positions:["Safety Officer","Security Officer","Medical Officer"]},
];
// Flat list of all positions across departments (derived, used as fallback)
const ROLES = ["Captain","First Mate","Engineer","Deck Officer","Steward","Cook","Able Seaman","Ordinary Seaman"];
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const WDAYS  = ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
const COLOR_OPTS = [
  {v:"#3D8FBF",l:"Work Blue"},{v:"#1A5080",l:"Night Blue"},{v:"#2C5F8A",l:"Port Blue"},
  {v:"#3A8C5C",l:"Rest Green"},{v:"#E07A5F",l:"Standby"},{v:"#7B68A8",l:"Training"},
  {v:"#A07840",l:"Maintenance"},{v:"#C06080",l:"Pink"},{v:"#2A7F7F",l:"Teal"},{v:"#888888",l:"Grey"},
];
const NOTIF_OPTIONS = [
  {id:"shift_assigned",   label:"Shift assigned to me"},
  {id:"shift_changed",    label:"My shift changed"},
  {id:"mlc_violation",    label:"MLC violation detected"},
  {id:"swap_request",     label:"Swap / relief requests"},
  {id:"board_post",       label:"New shift board post"},
  {id:"approval_result",  label:"My request approved/denied"},
  {id:"forum_reply",      label:"Reply to my forum post"},
  {id:"vessel_change",    label:"Vessel assignment changed"},
];

// ─── Permission capabilities ──────────────────────────────────────────────────
// Each capability can be toggled on/off per permission level (read/write) by admin.
// Admin always has all capabilities.
const CAPABILITY_DEFS = [
  {id:"canDragTemplate",   group:"Shifts",    label:"Drag shift templates onto themselves",         desc:"Allow user to assign shifts to themselves via drag & drop"},
  {id:"canDragAny",        group:"Shifts",    label:"Drag templates onto any crew member",          desc:"Allow assigning shifts to other crew (admin-level action)"},
  {id:"canDeleteShift",    group:"Shifts",    label:"Delete shifts",                                desc:"Allow removing assigned shifts from the calendar"},
  {id:"canEditShift",      group:"Shifts",    label:"Edit shift times / vessel",                    desc:"Allow changing shift start, end time and vessel assignment"},
  {id:"canCopyShift",      group:"Shifts",    label:"Copy / extend shifts",                         desc:"Allow duplicating a shift to other days"},
  {id:"canLogOvertime",    group:"Shifts",    label:"Log overtime hours",                           desc:"Allow adding overtime entries to their own shifts"},
  {id:"canRequestSwap",    group:"Requests",  label:"Request shift swap",                           desc:"Allow submitting swap requests for admin approval"},
  {id:"canRequestRelief",  group:"Requests",  label:"Request shift relief",                         desc:"Allow submitting relief requests for admin approval"},
  {id:"canPostBoard",      group:"Board",     label:"Post to shift board",                          desc:"Allow posting vacant/giveaway/exchange on the shift board"},
  {id:"canApplyBoard",     group:"Board",     label:"Apply for shifts on the board",                desc:"Allow applying for posted shifts"},
  {id:"canViewMLC",        group:"Reports",   label:"View MLC monitor & violations",                desc:"Allow viewing the MLC compliance dashboard"},
  {id:"canViewKS0300",     group:"Reports",   label:"View & export KS-0300 report",                 desc:"Allow viewing and downloading rest-hour reports"},
  {id:"canViewDirectory",  group:"Directory", label:"View crew directory",                          desc:"Allow browsing other crew members' contact information"},
  {id:"canPostForum",      group:"Forum",     label:"Post in forum",                                desc:"Allow writing posts and replies in the crew forum"},
];

// Default policies per level. Admin always gets everything (enforced in code).
const DEFAULT_POLICIES = {
  read: {
    canDragTemplate:false, canDragAny:false, canDeleteShift:false, canEditShift:false,
    canCopyShift:false,    canLogOvertime:true, canRequestSwap:false, canRequestRelief:false,
    canPostBoard:false,    canApplyBoard:true,  canViewMLC:true, canViewKS0300:false,
    canViewDirectory:true, canPostForum:true,
  },
  write: {
    canDragTemplate:true,  canDragAny:false,  canDeleteShift:false, canEditShift:true,
    canCopyShift:true,     canLogOvertime:true, canRequestSwap:true, canRequestRelief:true,
    canPostBoard:true,     canApplyBoard:true,  canViewMLC:true, canViewKS0300:true,
    canViewDirectory:true, canPostForum:true,
  },
};

// ─── Time helpers ──────────────────────────────────────────────────────────────
function hmToFrac(hm){ const [h,m]=(hm||"00:00").split(":").map(Number); return h+(m||0)/60; }
function fracToHm(f){ const h=Math.floor(f%24); const m=Math.round(((f%24)-h)*60); return `${String(h).padStart(2,"0")}:${String(m).padStart(2,"0")}`; }
function fmtDur(d){ const tm=Math.round(d*60); return tm%60===0?`${tm/60}h`:`${Math.floor(tm/60)}h ${tm%60}m`; }
function durBetween(s,e){ return e>s?e-s:(24-s)+e; }

// ─── Date helpers ──────────────────────────────────────────────────────────────
function daysInMonth(y,m){ return new Date(y,m+1,0).getDate(); }
function firstDow(y,m){ const d=new Date(y,m,1).getDay(); return d===0?6:d-1; }
function dk(y,m,d){ return `${y}-${String(m+1).padStart(2,"0")}-${String(d).padStart(2,"0")}`; }
function today(){ const n=new Date(); return {y:n.getFullYear(),m:n.getMonth(),d:n.getDate()}; }
function parseKey(k){ const [y,m,d]=k.split("-").map(Number); return {y,m:m-1,d}; }
function toAbsMin(key,startH){ const {y,m,d}=parseKey(key); return (new Date(y,m,d).getTime()/60000)+startH*60; }
function fmtKey(key){ const {y,m,d}=parseKey(key); return `${MONTHS[m].slice(0,3)} ${d}, ${y}`; }
function keyToDate(k){ const {y,m,d}=parseKey(k); return new Date(y,m,d); }
function dateToKey(d){ return dk(d.getFullYear(),d.getMonth(),d.getDate()); }
function addDays(key,n){ const d=keyToDate(key); d.setDate(d.getDate()+n); return dateToKey(d); }
function isoWeek(date){
  const d=new Date(Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()));
  d.setUTCDate(d.getUTCDate()+4-(d.getUTCDay()||7));
  return Math.ceil((((d-new Date(Date.UTC(d.getUTCFullYear(),0,1)))/86400000)+1)/7);
}
function weekStart(y,m,d){ const date=new Date(y,m,d); date.setDate(date.getDate()-(date.getDay()===0?6:date.getDay()-1)); return date; }

// ─── MLC Engine ────────────────────────────────────────────────────────────────
// The MLC "hour bank" model:
//   - Any time NOT recorded as work is counted as rest.
//   - Windows are evaluated at every work boundary.
//   - A single 12h shift leaves 12h rest in any 24h window starting at
//     the shift's start — so it's always compliant on its own.

// Merge overlapping/adjacent intervals and return sorted merged list
function mergeIntervals(ivs){
  const s=[...ivs].sort((a,b)=>a.s-b.s); const m=[];
  s.forEach(iv=>{ if(!m.length||iv.s>m.at(-1).e) m.push({...iv}); else m.at(-1).e=Math.max(m.at(-1).e,iv.e); });
  return m;
}

// Given merged work intervals and a time range [ws,we], return total REST minutes
function restInRange(mergedWork, ws, we){
  // rest = range length - work within range
  const rangeDur = we - ws;
  const workDur = mergedWork.reduce((a,w)=>a+Math.max(0,Math.min(w.e,we)-Math.max(w.s,ws)),0);
  return Math.max(0, rangeDur - workDur);
}

// Given merged work intervals and a time range, return rest sub-intervals
function restIntervals(mergedWork, ws, we){
  const rests=[]; let cur=ws;
  mergedWork.forEach(w=>{
    const wStart=Math.max(w.s,ws), wEnd=Math.min(w.e,we);
    if(wStart>cur) rests.push({s:cur,e:wStart});
    if(wEnd>cur) cur=wEnd;
  });
  if(cur<we) rests.push({s:cur,e:we});
  return rests;
}

function checkMLC(workIntervals){
  // workIntervals: array of {startMin, endMin} — work only, no rest needed
  if(!workIntervals.length) return [];
  const violations=[];
  // Build merged work as {s,e} objects
  const merged = mergeIntervals(workIntervals.map(w=>({s:w.startMin,e:w.endMin})));
  if(!merged.length) return [];

  const overallStart = merged[0].s;
  const overallEnd   = merged.at(-1).e;

  // Only check windows that span actual recorded time + buffer
  // Anchors: every work start/end + day boundaries within span
  const anchors = new Set();
  merged.forEach(w=>{ anchors.add(w.s); anchors.add(w.e); });
  // Add daily anchors so windows also start at midnight boundaries
  let dayAnchor = Math.floor(overallStart/1440)*1440;
  while(dayAnchor <= overallEnd+1440){ anchors.add(dayAnchor); dayAnchor+=1440; }

  // R1: ≥10h rest in any 24h window starting at each anchor
  [...anchors].forEach(anchor=>{
    const ws=anchor, we=anchor+1440;
    // Only check if this window overlaps actual work periods
    const hasWork = merged.some(w=>w.s<we&&w.e>ws);
    if(!hasWork) return; // no work → full rest, skip
    const restMin = restInRange(merged, ws, we);
    if(restMin < 600){
      violations.push({rule:"R1",sev:"danger",
        detail:`Only ${(restMin/60).toFixed(1)} hrs rest in 24-hr window starting ${new Date(ws*60000).toISOString().slice(11,16)} (need ≥10)`,
        startMin:ws, endMin:we});
    } else {
      // R3: check split — how many rest sub-periods in this 24h window?
      const rPeriods = restIntervals(merged, ws, we);
      if(rPeriods.length > 2){
        violations.push({rule:"R3",sev:"danger",
          detail:`Rest is split into ${rPeriods.length} periods in 24-hr window (max 2 allowed)`,
          startMin:ws, endMin:we});
      } else if(rPeriods.length >= 2){
        const longest = Math.max(...rPeriods.map(r=>r.e-r.s));
        if(longest < 360){
          violations.push({rule:"R3",sev:"danger",
            detail:`Longest rest period ${(longest/60).toFixed(1)} hrs (need ≥6h when split)`,
            startMin:ws, endMin:we});
        }
      }
    }
  });

  // R4: no single work block > 14h (840 min)
  merged.forEach(w=>{
    const dur = w.e - w.s;
    if(dur > 840){
      violations.push({rule:"R4",sev:"danger",
        detail:`${(dur/60).toFixed(1)}-hr continuous work block exceeds 14-hr limit`,
        startMin:w.s, endMin:w.e});
    }
  });

  // R2: ≥77h rest in any 168h (7-day) window
  [...anchors].forEach(anchor=>{
    const ws=anchor, we=anchor+10080;
    const hasWork = merged.some(w=>w.s<we&&w.e>ws);
    if(!hasWork) return;
    const restMin = restInRange(merged, ws, we);
    if(restMin < 4620){
      violations.push({rule:"R2",sev:"warn",
        detail:`Only ${(restMin/60).toFixed(1)} hrs rest in 7-day window (need ≥77)`,
        startMin:ws, endMin:we});
    }
  });

  // R5: average work ≤56h/week over any 12-week period
  // Group work minutes into ISO weeks
  const weekWork={};
  merged.forEach(w=>{
    // split across week boundaries
    let cur=w.s;
    while(cur<w.e){
      const date=new Date(cur*60000);
      const wk=`${date.getUTCFullYear()}-W${String(isoWeek(date)).padStart(2,"0")}`;
      // end of this week (next Monday 00:00)
      const dow=date.getUTCDay()===0?6:date.getUTCDay()-1;
      const weekEndMin=cur+(7-dow)*1440-date.getUTCHours()*60-date.getUTCMinutes();
      const segEnd=Math.min(w.e,weekEndMin);
      weekWork[wk]=(weekWork[wk]||0)+(segEnd-cur);
      cur=segEnd;
    }
  });
  const wks=Object.keys(weekWork).sort();
  for(let i=0;i<=wks.length-12;i++){
    const avg=wks.slice(i,i+12).reduce((a,k)=>a+(weekWork[k]||0),0)/12;
    if(avg>3360){
      violations.push({rule:"R5",sev:"warn",
        detail:`Avg ${(avg/60).toFixed(1)} hrs/week over 12-week window (limit ≤56)`,
        startMin:0, endMin:0});
    }
  }

  // Deduplicate
  const seen=new Set();
  return violations.filter(v=>{
    const k=`${v.rule}-${Math.round(v.startMin/60)}-${v.detail.slice(0,30)}`;
    if(seen.has(k)) return false; seen.add(k); return true;
  });
}

function buildViolations(shifts,crew){
  // Collect work intervals per crew member (rest = everything else)
  const byCrewWork={};
  Object.entries(shifts).forEach(([key,ds])=>{ ds.forEach(s=>{
    if(s.isRest) return; // rest is implicit — not needed
    if(!byCrewWork[s.crewId]) byCrewWork[s.crewId]=[];
    const sm=toAbsMin(key,s.startH);
    byCrewWork[s.crewId].push({startMin:sm, endMin:sm+s.durationH*60});
  }); });
  const res={};
  crew.forEach(c=>{
    const workIs=byCrewWork[c.id]||[];
    res[c.id]=checkMLC(workIs);
  });
  return res;
}
function wouldViolate(shifts,crewId,key,s){ const t={...shifts,[key]:[...(shifts[key]||[]),{id:"__t",crewId,...s}]}; return (buildViolations(t,[{id:crewId}])[crewId]||[]).length>0; }
function violationDaysForCrew(violations,crewId){
  const days=new Set();
  (violations[crewId]||[]).forEach(v=>{ if(!v.startMin&&!v.endMin) return; let m=Math.floor(v.startMin/1440)*1440; while(m<=v.endMin){const date=new Date(m*60000);days.add(dk(date.getFullYear(),date.getMonth(),date.getDate()));m+=1440;} });
  return days;
}
// Rest is automatically calculated as 24h minus recorded work hours per day
function monthlyRestSummary(shifts,crewId,year,month){
  const dim=daysInMonth(year,month), rows=[]; let totalRestH=0,totalWorkH=0;
  for(let d=1;d<=dim;d++){
    const dayS=(shifts[dk(year,month,d)]||[]).filter(s=>s.crewId===crewId);
    const workShifts=dayS.filter(s=>!s.isRest);
    const workH=Math.min(24,workShifts.reduce((a,s)=>a+s.durationH,0));
    const restH=Math.max(0,24-workH);
    totalRestH+=restH; totalWorkH+=workH;
    rows.push({d,restH,workH,shifts:workShifts,allShifts:dayS});
  }
  return {rows,totalRestH,totalWorkH,dim};
}

// ─── Seed data ─────────────────────────────────────────────────────────────────
const SEED_TEMPLATES=[
  {id:"t1",name:"Day Watch",   startH:6,  durationH:12,isRest:false,color:"#3D8FBF",note:"Standard day watch 06-18"},
  {id:"t2",name:"Night Watch", startH:18, durationH:12,isRest:false,color:"#1A5080",note:"Standard night watch 18-06"},
  {id:"t3",name:"Port Watch",  startH:0,  durationH:12,isRest:false,color:"#2C5F8A",note:"Port duty 00-12"},
  {id:"t4",name:"Standby",     startH:8,  durationH:8, isRest:false,color:"#E07A5F",note:"On-call standby 08-16"},
  {id:"t5",name:"Maintenance", startH:8,  durationH:6, isRest:false,color:"#A07840",note:"Maintenance work 08-14"},
  {id:"t6",name:"Training",    startH:8,  durationH:4, isRest:false,color:"#7B68A8",note:"Safety training 08-12"},
  {id:"t7",name:"Rest Day",    startH:0,  durationH:24,isRest:true, color:"#3A8C5C",note:"Full rest day"},
  {id:"t8",name:"Night Rest",  startH:22, durationH:10,isRest:true, color:"#2A6040",note:"Overnight rest 22-08"},
];
const SEED_VESSELS=[
  {id:"v1",name:"MV Fjord Queen",   imo:"IMO9234567",flag:"NOR",type:"Ferry"},
  {id:"v2",name:"MV Nordic Star",   imo:"IMO8765432",flag:"NOR",type:"Ferry"},
  {id:"v3",name:"MV Sea Breeze",    imo:"IMO7654321",flag:"NOR",type:"Ferry"},
  {id:"v4",name:"MV Island Runner", imo:"IMO6543210",flag:"NOR",type:"Ferry"},
  {id:"v5",name:"MV Coastal Wind",  imo:"IMO5432109",flag:"NOR",type:"Ferry"},
];
// Default notifications: all on
const defaultNotifs = ()=> Object.fromEntries(NOTIF_OPTIONS.map(o=>[o.id,true]));

const SEED_CREW=[
  {id:1,name:"Erik Svensson",  email:"erik@svensson.se",  phone:"+47 900 11 111",role:"Captain",      deptId:"d4",homeVesselId:"v1",avatar:"ES",color:"#3D8FBF",perm:"admin",  notifSettings:defaultNotifs()},
  {id:2,name:"Maria Hansen",   email:"maria@hansen.no",   phone:"+47 900 22 222",role:"First Mate",   deptId:"d1",homeVesselId:"v1",avatar:"MH",color:"#E07A5F",perm:"write",  notifSettings:defaultNotifs()},
  {id:3,name:"Tomás Pereira",  email:"tomas@pereira.pt",  phone:"+351 900 333 33",role:"Engineer",    deptId:"d2",homeVesselId:"v2",avatar:"TP",color:"#5A8C6E",perm:"write",  notifSettings:defaultNotifs()},
  {id:4,name:"Ingrid Berg",    email:"ingrid@berg.no",    phone:"+47 900 44 444",role:"Steward",      deptId:"d3",homeVesselId:"v1",avatar:"IB",color:"#7B68A8",perm:"read",   notifSettings:defaultNotifs()},
  {id:5,name:"James O'Brien",  email:"james@obrien.ie",   phone:"+353 87 555 5555",role:"Deck Officer",deptId:"d1",homeVesselId:"v3",avatar:"JO",color:"#A07840",perm:"write",  notifSettings:defaultNotifs()},
  {id:6,name:"Lena Karlsson",  email:"lena@karlsson.se",  phone:"+46 700 666 66",role:"Able Seaman",  deptId:"d1",homeVesselId:null,avatar:"LK",color:"#2A7F7F",perm:"write",  notifSettings:defaultNotifs()},
  {id:7,name:"Bjørn Haugen",   email:"bjorn@haugen.no",   phone:"+47 900 77 777",role:"Able Seaman",  deptId:"d1",homeVesselId:null,avatar:"BH",color:"#888888",perm:"write",  notifSettings:defaultNotifs()},
];

function buildSeedShifts(templates){
  const {y,m}=today(); const shifts={};
  const T=id=>templates.find(t=>t.id===id);
  for(let d=1;d<=daysInMonth(y,m);d++){
    const key=dk(y,m,d);
    if(d%7===0){
      shifts[key]=[
        {id:`s${d}a`,crewId:1,vesselId:"v1",templateId:"t7",...T("t7"),note:""},
        {id:`s${d}b`,crewId:2,vesselId:"v1",templateId:"t7",...T("t7"),note:""},
      ];
    } else if(d%3===0){
      shifts[key]=[
        {id:`s${d}a`,crewId:1,vesselId:"v1",templateId:"t1",...T("t1"),note:""},
        {id:`s${d}b`,crewId:2,vesselId:"v1",templateId:"t2",...T("t2"),note:""},
        {id:`s${d}c`,crewId:3,vesselId:"v2",templateId:"t5",...T("t5"),note:""},
        {id:`s${d}d`,crewId:6,vesselId:"v3",templateId:"t4",...T("t4"),note:""},
      ];
    } else {
      shifts[key]=[
        {id:`s${d}a`,crewId:1,vesselId:"v1",templateId:"t1",...T("t1"),note:""},
        {id:`s${d}b`,crewId:2,vesselId:"v1",templateId:"t2",...T("t2"),note:""},
        {id:`s${d}c`,crewId:6,vesselId:"v2",templateId:"t1",...T("t1"),note:""},
      ];
    }
  }
  return shifts;
}

const SEED_APPROVALS=[
  {id:"q1",type:"swap",requestedBy:2,requestedByName:"Maria Hansen",targetId:3,targetName:"Tomás Pereira",shiftA:{key:addDays(dk(today().y,today().m,today().d),2),label:"Night Watch"},shiftB:{key:addDays(dk(today().y,today().m,today().d),4),label:"Maintenance"},note:"Personal reasons",status:"pending",createdAt:"1h ago",mlcOk:true},
];
const SEED_POSTS=[
  {id:"p1",authorId:1,authorName:"Erik Svensson",authorAvatar:"ES",authorColor:"#3D8FBF",channel:"announcements",text:"🚢 Welcome to CrewCal! Drag shift templates onto crew to assign. Drag shifts sideways to copy to next day. Drop onto 🗑 to delete.",timestamp:"2d ago",replies:[],pinned:true},
  {id:"p2",authorId:2,authorName:"Maria Hansen",authorAvatar:"MH",authorColor:"#E07A5F",channel:"general",text:"Reminder: night watch crew should check the updated vessel assignments before the weekend.",timestamp:"5h ago",replies:[{id:"r1",authorId:3,authorName:"Tomás Pereira",authorAvatar:"TP",authorColor:"#5A8C6E",text:"Got it, thanks!",timestamp:"4h ago"}],pinned:false},
];
const FORUM_CHANNELS=[{id:"general",label:"General",icon:"💬"},{id:"announcements",label:"Announcements",icon:"📢"},{id:"engine",label:"Engine Room",icon:"⚙️"},{id:"deck",label:"Deck",icon:"🧭"},{id:"catering",label:"Catering",icon:"🍽️"}];

let _nid=200;
function mkNotif(msg,kind){ return {id:++_nid,msg,kind,read:false,time:"Now"}; }

// ─────────────────────────────── App ──────────────────────────────────────────
export default function App(){
  const [departments,setDepartments] = useState(SEED_DEPARTMENTS);
  const [policies,setPolicies] = useState({...DEFAULT_POLICIES}); // {read:{...}, write:{...}}
  const [vessels,  setVessels]   = useState(SEED_VESSELS);
  const [crew,     setCrew]      = useState(SEED_CREW);
  const [templates,setTemplates] = useState(SEED_TEMPLATES);
  const [shifts,   setShifts]    = useState(()=>buildSeedShifts(SEED_TEMPLATES));
  const [approvals,setApprovals] = useState(SEED_APPROVALS);
  const [notifs,   setNotifs]    = useState([
    {id:1,msg:"Vacant Day Watch posted for Deck Officers",kind:"board",read:false,time:"2h ago"},
    {id:2,msg:"⚠️ MLC: potential rest violation detected",kind:"mlc",read:false,time:"3h ago"},
    {id:3,msg:"📋 Swap request pending approval",kind:"approval",read:false,time:"1h ago"},
  ]);
  const [posts,    setPosts]     = useState(SEED_POSTS);

  // UI state
  const [tab,          setTab]          = useState("roster");
  const [calView,      setCalView]      = useState("week");
  const [year,         setYear]         = useState(today().y);
  const [month,        setMonth]        = useState(today().m);
  const [selDay,       setSelDay]       = useState(today().d);
  const [filterVessel,   setFilterVessel]   = useState("all");
  const [filterCategory, setFilterCategory] = useState("all"); // role category
  const [filterTemplate, setFilterTemplate] = useState("all"); // template id or "all"
  const [selectedCrew,   setSelectedCrew]   = useState(new Set()); // Set of crewIds; empty = all
  const [adminTab,     setAdminTab]     = useState("templates");
  const [mlcCrewSel,   setMlcCrewSel]   = useState(null);
  const [toast,        setToast]        = useState(null);
  const [forumChannel, setForumChannel] = useState("general");
  const [forumChannels,setForumChannels] = useState([
    {id:"general",     label:"General",      icon:"💬"},
    {id:"announcements",label:"Announcements",icon:"📢"},
    {id:"engine",      label:"Engine Room",  icon:"⚙️"},
    {id:"deck",        label:"Deck",         icon:"🧭"},
    {id:"catering",    label:"Catering",     icon:"🍽️"},
  ]);
  const [newPostText,  setNewPostText]  = useState("");
  const [postImage,    setPostImage]    = useState(null); // base64 data url
  const [replyTo,      setReplyTo]      = useState(null);
  const [replyText,    setReplyText]    = useState("");
  const [expandedPost, setExpandedPost] = useState(null);

  // Modals
  const [showOvertimeForm, setShowOvertimeForm] = useState(null);
  const [showEditShift,    setShowEditShift]    = useState(null);
  const [showExtend,       setShowExtend]       = useState(null);
  const [showTemplateForm, setShowTemplateForm] = useState(null);
  const [showVesselForm,   setShowVesselForm]   = useState(null);
  const [showInvite,       setShowInvite]       = useState(false);
  const [showMLCInfo,      setShowMLCInfo]      = useState(false);
  const [showKS,           setShowKS]           = useState(false);
  const [ksCrewId,         setKsCrewId]         = useState(1);
  const [ksYear,           setKsYear]           = useState(today().y);
  const [ksMonth,          setKsMonth]          = useState(today().m);
  const [showNotifSettings,setShowNotifSettings]= useState(false); // own notif settings
  // Directory page filters
  const [dirVessel,  setDirVessel]   = useState("all");
  const [dirDept,    setDirDept]     = useState("all");
  const [dirPosition,setDirPosition] = useState("all");
  const [dirSearch,  setDirSearch]   = useState("");
  const [dirExpanded,setDirExpanded] = useState(null); // expanded crew card id
  // Pending drop: when a flex crew (no home vessel) is the drop target, ask which vessel first
  const [pendingDrop,setPendingDrop] = useState(null); // {crewId, key, tmpl} | null
  // Request form: swap / relief / giveaway request from a shift
  const [showRequestForm,setShowRequestForm] = useState(null); // {shift, key} | null

  // Drag state — using a ref so drag handlers don't cause re-renders
  const drag = useState({type:null,templateId:null,shiftId:null,shiftKey:null,crewId:null})[0];
  const [dropTarget, setDropTarget] = useState(null); // {crewId,key} | "trash"
  const [isDragging, setIsDragging] = useState(false);
  const rosterScrollRef = useRef(null); // for auto-scroll during drag

  const ME = crew[0]; // simulated logged-in user

  // Check if current user has a given capability
  function can(capability){
    if(ME.perm==="admin") return true; // admin always has everything
    const levelPolicy = policies[ME.perm] || {};
    return levelPolicy[capability] === true;
  }

  const t  = today();
  const unread           = notifs.filter(n=>!n.read).length;
  const pendingApprovals = approvals.filter(a=>a.status==="pending").length;

  const violations = useMemo(()=>buildViolations(shifts,crew),[shifts,crew]);
  const mlcStats   = useMemo(()=>crew.map(c=>({...c,danger:(violations[c.id]||[]).filter(v=>v.sev==="danger").length,warn:(violations[c.id]||[]).filter(v=>v.sev==="warn").length,total:(violations[c.id]||[]).length})),[violations,crew]);
  const totalDanger= mlcStats.reduce((a,c)=>a+c.danger,0);
  const totalWarn  = mlcStats.reduce((a,c)=>a+c.warn,0);
  const monthViolDays=useMemo(()=>{ const days=new Set(); crew.forEach(c=>{ violationDaysForCrew(violations,c.id).forEach(k=>{ const p=parseKey(k); if(p.y===year&&p.m===month) days.add(p.d); }); }); return days; },[violations,crew,year,month]);

  function showToast(msg,kind="success"){ setToast({msg,kind}); setTimeout(()=>setToast(null),3000); }

  function prevPeriod(){
    if(calView==="month"){ if(month===0){setYear(y=>y-1);setMonth(11);}else setMonth(m=>m-1); }
    else{ const d=new Date(year,month,selDay); d.setDate(d.getDate()-7); setYear(d.getFullYear());setMonth(d.getMonth());setSelDay(d.getDate()); }
  }
  function nextPeriod(){
    if(calView==="month"){ if(month===11){setYear(y=>y+1);setMonth(0);}else setMonth(m=>m+1); }
    else{ const d=new Date(year,month,selDay); d.setDate(d.getDate()+7); setYear(d.getFullYear());setMonth(d.getMonth());setSelDay(d.getDate()); }
  }

  // Category definitions for filter chips (mirrors CREW_CATEGORIES at top of file)
  const ROLE_CATEGORIES = [
    {id:"all",     label:"All",          roles:null},
    {id:"deck",    label:"Deck",         roles:["Captain","First Mate","Deck Officer"]},
    {id:"captains",label:"Captains",     roles:["Captain"]},
    {id:"ab",      label:"Ratings",      roles:["Able Seaman","Ordinary Seaman"]},
    {id:"engine",  label:"Engine",       roles:["Engineer"]},
    {id:"catering",label:"Catering",     roles:["Steward","Cook"]},
  ];

  const weekDays=useMemo(()=>{ const ws=weekStart(year,month,selDay); return Array.from({length:7},(_,i)=>{ const d=new Date(ws); d.setDate(d.getDate()+i); return {date:d,key:dateToKey(d)}; }); },[year,month,selDay]);
  const periodTitle=calView==="month"?`${MONTHS[month]} ${year}`:(()=>{ const ws=weekStart(year,month,selDay),we=new Date(ws);we.setDate(we.getDate()+6);return`${ws.getDate()} ${MONTHS[ws.getMonth()].slice(0,3)} – ${we.getDate()} ${MONTHS[we.getMonth()].slice(0,3)} ${year}`; })();

  const rosterCrew = useMemo(()=>{
    return crew.filter(c=>{
      // Vessel filter
      if(filterVessel!=="all"){
        const hasShiftOnVessel=Object.values(shifts).some(ds=>ds.some(s=>s.crewId===c.id&&s.vesselId===filterVessel));
        if(c.homeVesselId!==filterVessel&&!hasShiftOnVessel) return false;
      }
      // Category filter
      if(filterCategory!=="all"){
        const cat=ROLE_CATEGORIES.find(x=>x.id===filterCategory);
        if(cat?.roles&&!cat.roles.includes(c.role)) return false;
      }
      // Multi-crew selection: if any selected, only show those
      if(selectedCrew.size>0&&!selectedCrew.has(c.id)) return false;
      // Template filter: only show crew who have that template assigned this week
      if(filterTemplate!=="all"){
        const weekKeys=weekDays.map(w=>w.key);
        const hasTemplate=weekKeys.some(key=>(shifts[key]||[]).some(s=>s.crewId===c.id&&s.templateId===filterTemplate));
        if(!hasTemplate) return false;
      }
      return true;
    });
  },[crew,filterVessel,filterCategory,filterTemplate,selectedCrew,shifts,weekDays]);

  function toggleCrewSelect(id){
    setSelectedCrew(prev=>{
      const next=new Set(prev);
      if(next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }
  function clearCrewSelect(){ setSelectedCrew(new Set()); }

  // ── Drag helpers ──────────────────────────────────────────────────────────────
  function startDragTemplate(tmplId){ drag.type="template"; drag.templateId=tmplId; setIsDragging(true); }
  function startDragShift(shiftId, shiftKey, crewId, mode="copy"){ drag.type=mode==="cut"?"cut":"shift"; drag.shiftId=shiftId; drag.shiftKey=shiftKey; drag.crewId=crewId; setIsDragging(true); }
  function endDrag(){ drag.type=null; drag.templateId=null; drag.shiftId=null; drag.shiftKey=null; drag.crewId=null; setDropTarget(null); setIsDragging(false); }

  function handleDrop(target){ // target = {crewId,key} | "trash"
    if(!isDragging){ endDrag(); return; }

    if(target==="trash"){
      if(drag.type==="shift"&&drag.shiftId&&drag.shiftKey){
        setShifts(s=>({...s,[drag.shiftKey]:(s[drag.shiftKey]||[]).filter(x=>x.id!==drag.shiftId)}));
        showToast("Shift deleted 🗑");
      }
      endDrag(); return;
    }

    const {crewId,key}=target;

    if(drag.type==="template"&&drag.templateId){
      const tmpl=templates.find(t=>t.id===drag.templateId);
      if(!tmpl){ endDrag(); return; }
      const mem=crew.find(c=>c.id===crewId);
      // Check permission: dragging onto yourself vs someone else
      const isSelf = crewId === ME.id;
      if(isSelf && !can("canDragTemplate")){ showToast("You don't have permission to assign shifts","error"); endDrag(); return; }
      if(!isSelf && !can("canDragAny")){ showToast("You don't have permission to assign shifts to other crew","error"); endDrag(); return; }
      if(!mem?.homeVesselId){
        setPendingDrop({crewId,key,tmpl});
        endDrag(); return;
      }
      const vesselId=mem.homeVesselId;
      doAssignShift({crewId,key,tmpl,vesselId});
    }

    if(drag.type==="shift"&&drag.shiftId&&drag.shiftKey){
      // Copy shift to adjacent day (shift dragged sideways)
      const srcShift=(shifts[drag.shiftKey]||[]).find(s=>s.id===drag.shiftId);
      if(srcShift){
        const sameDaySameCrew=key===drag.shiftKey&&crewId===srcShift.crewId;
        if(!sameDaySameCrew){
          const entry={...srcShift,id:`s${Date.now()}`,crewId, vesselId:srcShift.vesselId};
          setShifts(s=>({...s,[key]:[...(s[key]||[]).filter(x=>x.crewId!==crewId),entry]}));
          const willVio=wouldViolate(shifts,crewId,key,srcShift);
          if(willVio) showToast("Shift copied — ⚠️ MLC risk!","warn");
          else showToast(`Shift copied to ${fmtKey(key)} ✓`);
        }
      }
    }
    if(drag.type==="cut"&&drag.shiftId&&drag.shiftKey){
      // Move (cut+paste) shift to a new crew member or new day — removes from source
      const srcShift=(shifts[drag.shiftKey]||[]).find(s=>s.id===drag.shiftId);
      if(srcShift){
        const sameDaySameCrew=key===drag.shiftKey&&crewId===srcShift.crewId;
        if(!sameDaySameCrew){
          const entry={...srcShift,id:`s${Date.now()}`,crewId, vesselId:srcShift.vesselId};
          setShifts(s=>{
            const ns={...s};
            // Remove from source
            ns[drag.shiftKey]=(ns[drag.shiftKey]||[]).filter(x=>x.id!==drag.shiftId);
            // Place on target (replace existing shift for that crew on that day)
            ns[key]=[...(ns[key]||[]).filter(x=>x.crewId!==crewId),entry];
            return ns;
          });
          const mem=crew.find(c=>c.id===crewId);
          const willVio=wouldViolate(shifts,crewId,key,srcShift);
          if(willVio){ showToast(`Moved to ${mem?.name} — ⚠️ MLC risk!`,"warn"); }
          else showToast(`Shift moved to ${mem?.name} ✓`);
        }
      }
    }
    endDrag();
  }

  // ── Shift operations ──────────────────────────────────────────────────────────
  // Complete a shift assignment (used by both direct drop and vessel-picker modal)
  function doAssignShift({crewId,key,tmpl,vesselId}){
    const mem=crew.find(c=>c.id===crewId);
    const entry={id:`s${Date.now()}`,crewId,vesselId,templateId:tmpl.id,...tmpl,note:"",isOvertime:false};
    setShifts(s=>({...s,[key]:[...(s[key]||[]).filter(x=>x.crewId!==crewId),entry]}));
    const willVio=wouldViolate(shifts,crewId,key,entry);
    if(willVio){ setNotifs(n=>[mkNotif(`⚠️ MLC: ${mem?.name} may violate rest rules`,"mlc"),...n]); showToast(`${tmpl.name} → ${mem?.name} ⚠️ MLC risk!`,"warn"); }
    else showToast(`${tmpl.name} → ${mem?.name} ✓`);
    setPendingDrop(null);
  }

  function deleteShift(key,id){ setShifts(s=>({...s,[key]:(s[key]||[]).filter(x=>x.id!==id)})); showToast("Shift deleted"); setShowEditShift(null); }
  function saveEditShift(updated){
    // updated comes from EditShiftForm: {...originalShift, key, startH, durationH, isRest, note, vesselId}
    // We must use the KEY stored in showEditShift (the source of truth), not anything from the form
    const key = showEditShift?.key;
    const id  = showEditShift?.id;
    if(!key || !id){ showToast("Edit error — shift not found","error"); return; }
    setShifts(s=>{
      const day = s[key] || [];
      // Only update — never insert. Find by id and replace in-place.
      if(!day.find(x=>x.id===id)) return s; // id not found, do nothing
      return {
        ...s,
        [key]: day.map(x=>x.id===id ? {...x, startH:updated.startH, durationH:updated.durationH, isRest:updated.isRest, note:updated.note, vesselId:updated.vesselId} : x)
      };
    });
    showToast("Shift updated ✓");
    setShowEditShift(null);
  }
  function logOvertime({startHM,endHM,note,vesselId}){
    if(!showOvertimeForm) return;
    const {crewId,key}=showOvertimeForm;
    const startH=hmToFrac(startHM),endH=hmToFrac(endHM),durationH=durBetween(startH,endH);
    if(durationH<=0||durationH>24){ showToast("Invalid time range","error"); return; }
    const entry={id:`s${Date.now()}`,crewId,vesselId:vesselId||null,label:"Overtime",startH,durationH,isRest:false,color:"#C06080",note:note||"Overtime",isOvertime:true,templateId:null};
    setShifts(s=>({...s,[key]:[...(s[key]||[]),entry]}));
    showToast("Overtime logged ✓"); setShowOvertimeForm(null);
  }
  function copyShiftTo(shift,sourceKey,targetKeys){
    let ns={...shifts}; let vioCount=0;
    targetKeys.forEach(key=>{
      const entry={...shift,id:`s${Date.now()+Math.random()}`,note:shift.note||""};
      ns={...ns,[key]:[...(ns[key]||[]).filter(x=>x.crewId!==shift.crewId),entry]};
      if(wouldViolate(ns,shift.crewId,key,shift)) vioCount++;
    });
    setShifts(ns);
    if(vioCount>0) showToast(`Copied — ⚠️ ${vioCount} MLC risk(s)!`,"warn");
    else showToast(`Copied to ${targetKeys.length} day${targetKeys.length>1?"s":""} ✓`);
    setShowExtend(null);
  }

  // ── Template CRUD ─────────────────────────────────────────────────────────────
  function saveTemplate(t){ if(t.id&&t.id!=="new"){ setTemplates(ts=>ts.map(x=>x.id===t.id?t:x)); showToast("Updated ✓"); } else{ setTemplates(ts=>[...ts,{...t,id:`t${Date.now()}`}]); showToast("Created ✓"); } setShowTemplateForm(null); }
  function deleteTemplate(id){ setTemplates(ts=>ts.filter(t=>t.id!==id)); showToast("Deleted"); setShowTemplateForm(null); }

  // ── Vessel CRUD ───────────────────────────────────────────────────────────────
  function saveVessel(v){ if(v.id&&v.id!=="new"){ setVessels(vs=>vs.map(x=>x.id===v.id?v:x)); showToast("Updated ✓"); } else{ setVessels(vs=>[...vs,{...v,id:`v${Date.now()}`}]); showToast("Vessel added ✓"); } setShowVesselForm(null); }
  function deleteVessel(id){ setVessels(vs=>vs.filter(v=>v.id!==id)); showToast("Vessel removed"); setShowVesselForm(null); }

  // ── Crew ──────────────────────────────────────────────────────────────────────
  function inviteMember(name,email,role,homeVesselId,perm,phone="",deptId=""){
    const parts=name.trim().split(" "); const av=(parts[0][0]+(parts[1]?parts[1][0]:"")).toUpperCase();
    setCrew(c=>[...c,{id:Date.now(),name:name.trim(),email,phone,role,deptId,homeVesselId:homeVesselId||null,perm,avatar:av,color:`hsl(${Math.random()*360},55%,48%)`,notifSettings:defaultNotifs()}]);
    showToast(`${name.trim()} added ✓`); setShowInvite(false);
  }
  function updatePermission(id,perm){ setCrew(c=>c.map(x=>x.id===id?{...x,perm}:x)); showToast("Updated ✓"); }
  function removeMember(id){ setCrew(c=>c.filter(x=>x.id!==id)); showToast("Removed"); }
  function saveNotifSettings(id,ns){ setCrew(c=>c.map(x=>x.id===id?{...x,notifSettings:ns}:x)); showToast("Notification settings saved ✓"); setShowNotifSettings(false); }

  // ── Approvals ─────────────────────────────────────────────────────────────────
  function submitRequest({type, shift, shiftKey, targetCrewId, note}){
    // type: "swap" | "relief" | "giveaway"
    const myMem=crew.find(c=>c.id===shift.crewId);
    const targetMem=crew.find(c=>c.id===targetCrewId);
    const q={
      id:`q${Date.now()}`,
      type,
      requestedBy:shift.crewId,
      requestedByName:myMem?.name||"Unknown",
      targetId:targetCrewId||null,
      targetName:targetMem?.name||null,
      shiftA:{key:shiftKey, label:shift.label||shift.name, startH:shift.startH, durationH:shift.durationH},
      shiftB:null,
      note,
      status:"pending",
      createdAt:"Just now",
      mlcOk:true,
    };
    setApprovals(a=>[q,...a]);
    setNotifs(n=>[mkNotif(
      type==="swap"   ? `↔️ Swap request from ${myMem?.name} — pending approval`:
      type==="relief" ? `🔄 Relief request from ${myMem?.name} — pending approval`:
                        `🎁 ${myMem?.name} wants to give away a shift — pending approval`,
      "approval"
    ),...n]);
    showToast(`${type==="swap"?"Swap":type==="relief"?"Relief":"Giveaway"} request submitted ✓`);
    setShowRequestForm(null);
  }

  function approveRequest(qId){ setApprovals(a=>a.map(x=>x.id===qId?{...x,status:"approved"}:x)); showToast("Approved ✓"); }
  function denyRequest(qId){ setApprovals(a=>a.map(x=>x.id===qId?{...x,status:"denied"}:x)); showToast("Denied"); }

  // ── Forum ─────────────────────────────────────────────────────────────────────
  function submitPost(){ if(!newPostText.trim()&&!postImage) return; setPosts(ps=>[{id:`p${Date.now()}`,authorId:ME.id,authorName:ME.name,authorAvatar:ME.avatar,authorColor:ME.color,channel:forumChannel,text:newPostText.trim(),image:postImage||null,timestamp:"Just now",replies:[],pinned:false},...ps]); setNewPostText(""); setPostImage(null); showToast("Posted ✓"); }
  function submitReply(postId){ if(!replyText.trim()) return; setPosts(ps=>ps.map(p=>p.id===postId?{...p,replies:[...p.replies,{id:`r${Date.now()}`,authorId:ME.id,authorName:ME.name,authorAvatar:ME.avatar,authorColor:ME.color,text:replyText.trim(),timestamp:"Just now"}]}:p)); setReplyText(""); setReplyTo(null); showToast("Reply sent ✓"); }
  function togglePin(id){ setPosts(ps=>ps.map(p=>p.id===id?{...p,pinned:!p.pinned}:p)); }
  function deletePost(id){ setPosts(ps=>ps.filter(p=>p.id!==id)); }
  const channelPosts=useMemo(()=>{ const ch=posts.filter(p=>p.channel===forumChannel); return [...ch.filter(p=>p.pinned),...ch.filter(p=>!p.pinned)]; },[posts,forumChannel,forumChannels]);

  // Month grid
  const dim=daysInMonth(year,month),fd=firstDow(year,month);
  const cells=[]; for(let i=0;i<fd;i++) cells.push(null); for(let d=1;d<=dim;d++) cells.push(d);
  const isToday=(d)=>d===t.d&&month===t.m&&year===t.y;

  return(
    <div style={S.app}>
      {/* Header */}
      <header style={S.header}>
        <div style={S.hRow}>
          <div style={S.logo}><span style={{fontSize:24}}>⚓</span><div><div style={S.logoText}>CrewCal</div><div style={S.logoSub}>Maritime Roster · MLC 2006</div></div></div>
          <div style={{display:"flex",gap:6,alignItems:"center"}}>
            {pendingApprovals>0&&<button style={S.approvalBtn} onClick={()=>{setTab("admin");setAdminTab("approvals");}}>⚖️ {pendingApprovals}</button>}
            {ME.perm==="admin"&&<button style={S.invBtn} onClick={()=>setShowInvite(true)}>+ Add</button>}
          </div>
        </div>
        {(totalDanger>0||totalWarn>0)&&<div style={{...S.mlcBanner,background:totalDanger>0?"#7A1A10":"#6B4200"}} onClick={()=>setTab("mlc")}><span>{totalDanger>0?"🚨":"⚠️"}</span><span style={{flex:1}}>{totalDanger>0?`${totalDanger} MLC violation${totalDanger>1?"s":""}`:` ${totalWarn} MLC warning${totalWarn>1?"s":""}`}</span><span style={{fontSize:11,opacity:.8}}>View →</span></div>}
      </header>

      <main style={S.main}>

        {/* ══ ROSTER ══ */}
        {tab==="roster"&&(
          <div style={{display:"flex",flexDirection:"column",flex:1,minHeight:0}}>

            {/* Controls */}
            <div style={S.rosterControls}>
              <div style={{display:"flex",gap:7,alignItems:"center",flexWrap:"wrap"}}>
                <div style={S.viewToggle}>
                  <button style={{...S.viewBtn,...(calView==="week"?S.viewBtnActive:{})}} onClick={()=>setCalView("week")}>Week</button>
                  <button style={{...S.viewBtn,...(calView==="month"?S.viewBtnActive:{})}} onClick={()=>setCalView("month")}>Month</button>
                </div>
                <button style={S.navBtn2} onClick={prevPeriod}>‹</button>
                <span style={{...S.periodTitle,flex:1,textAlign:"center"}}>{periodTitle}</span>
                <button style={S.navBtn2} onClick={nextPeriod}>›</button>
              </div>
              {/* Row 1: Vessel + Category */}
              <div style={{display:"flex",gap:6,marginTop:8}}>
                <select style={{...S.filterSel,flex:1}} value={filterVessel} onChange={e=>setFilterVessel(e.target.value)}>
                  <option value="all">All Vessels</option>
                  {vessels.map(v=><option key={v.id} value={v.id}>{v.name.replace("MV ","")}</option>)}
                </select>
                <select style={{...S.filterSel,flex:1}} value={filterCategory} onChange={e=>{setFilterCategory(e.target.value);clearCrewSelect();}}>
                  <option value="all">All Positions</option>
                  {ROLE_CATEGORIES.filter(c=>c.id!=="all").map(c=><option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </div>
              {/* Row 1b: Template filter */}
              <div style={{marginTop:6}}>
                <select style={{...S.filterSel,width:"100%"}} value={filterTemplate} onChange={e=>setFilterTemplate(e.target.value)}>
                  <option value="all">All Shift Templates</option>
                  {templates.map(t=><option key={t.id} value={t.id}>{t.isRest?"😴":"⚓"} {t.name} ({fracToHm(t.startH)}–{fracToHm((t.startH+t.durationH)%24||24)})</option>)}
                </select>
              </div>

              {/* Row 2: Multi-crew selector */}
              <div style={{marginTop:6}}>
                <div style={{fontSize:9,color:C.muted,fontWeight:700,letterSpacing:.5,marginBottom:4}}>
                  SELECT CREW &nbsp;
                  {selectedCrew.size>0&&<button style={{background:"none",border:"none",color:C.coral,cursor:"pointer",fontSize:9,fontWeight:700,padding:0}} onClick={clearCrewSelect}>✕ Clear ({selectedCrew.size})</button>}
                </div>
                <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
                  {/* All button */}
                  <button
                    style={{...S.crewChip,...(selectedCrew.size===0?S.crewChipActive:{})}}
                    onClick={clearCrewSelect}>
                    All
                  </button>
                  {/* One chip per crew member (filtered by vessel+category already) */}
                  {crew.filter(c=>{
                    if(filterVessel!=="all"){
                      const hasShift=Object.values(shifts).some(ds=>ds.some(s=>s.crewId===c.id&&s.vesselId===filterVessel));
                      if(c.homeVesselId!==filterVessel&&!hasShift) return false;
                    }
                    if(filterCategory!=="all"){
                      const cat=ROLE_CATEGORIES.find(x=>x.id===filterCategory);
                      if(cat?.roles&&!cat.roles.includes(c.role)) return false;
                    }
                    return true;
                  }).map(c=>{
                    const sel=selectedCrew.has(c.id);
                    const hasViol=(mlcStats.find(s=>s.id===c.id)?.danger||0)>0;
                    return(
                      <button key={c.id}
                        style={{...S.crewChip,...(sel?S.crewChipActive:{}),borderLeft:`3px solid ${c.color}`,paddingLeft:6}}
                        onClick={()=>toggleCrewSelect(c.id)}>
                        {c.name.split(" ")[0]}{hasViol?" ⚠":""}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Template drag palette */}
            <div style={S.palette}>
              <div style={S.paletteLabel}>⬇ Drag onto crew · ↔ Drag shifts sideways to copy · Drop on 🗑 to delete</div>
              <div style={S.paletteRow}>
                {templates.map(tmpl=>(
                  <div key={tmpl.id} draggable
                    onDragStart={()=>startDragTemplate(tmpl.id)}
                    onDragEnd={endDrag}
                    style={{...S.templateChip,background:tmpl.color,opacity:drag.type==="template"&&drag.templateId===tmpl.id?.5:1}}>
                    {tmpl.isRest?"😴":"⚓"} {tmpl.name}
                    <span style={{fontSize:8,opacity:.8,marginLeft:3}}>{fracToHm(tmpl.startH)}</span>
                  </div>
                ))}
                {/* Trash bin — always visible when dragging */}
                <div
                  onDragOver={e=>{ e.preventDefault(); setDropTarget("trash"); }}
                  onDragLeave={()=>setDropTarget(dt=>dt==="trash"?null:dt)}
                  onDrop={e=>{ e.preventDefault(); handleDrop("trash"); }}
                  style={{...S.trashBin,...(dropTarget==="trash"?S.trashBinActive:{})}}>
                  🗑
                </div>
              </div>
            </div>

            {/* ── WEEK ROSTER GRID ── */}
            {calView==="week"&&(
              <div style={S.rosterWrap}>
                <div style={S.rosterHeader}>
                  <div style={S.crewColHdr}/>
                  {weekDays.map(({date,key})=>{
                    const isT=date.getDate()===t.d&&date.getMonth()===t.m&&date.getFullYear()===t.y;
                    const hasViol=crew.some(c=>violationDaysForCrew(violations,c.id).has(key));
                    return(
                      <div key={key} style={{...S.rosterDayHdr,...(isT?{background:C.steel}:{}),...(hasViol?{borderBottom:`2px solid ${C.danger}`}:{})}}>
                        <div style={{fontSize:9,color:C.muted,fontWeight:700}}>{WDAYS[date.getDay()===0?6:date.getDay()-1]}</div>
                        <div style={{fontSize:14,fontWeight:700,color:isT?C.foam:C.white}}>{date.getDate()}</div>
                        {hasViol&&<div style={{fontSize:7,color:C.coral}}>⚠ MLC</div>}
                      </div>
                    );
                  })}
                </div>
                <div
                  ref={rosterScrollRef}
                  style={{overflowY:"auto",flex:1}}
                  onDragOver={e=>{
                    // Auto-scroll: if dragging near top or bottom, scroll the container
                    if(!rosterScrollRef.current) return;
                    const rect=rosterScrollRef.current.getBoundingClientRect();
                    const zone=60; // px from edge to trigger scroll
                    if(e.clientY-rect.top<zone) rosterScrollRef.current.scrollTop-=8;
                    else if(rect.bottom-e.clientY<zone) rosterScrollRef.current.scrollTop+=8;
                  }}
                >
                  {rosterCrew.length===0&&<div style={{...S.empty,padding:24}}>No crew matches filters.</div>}
                  {rosterCrew.map(c=>{
                    const cs=mlcStats.find(s=>s.id===c.id);
                    return(
                      <div key={c.id} style={S.rosterRow}>
                        {/* Crew name cell */}
                        <div style={S.crewCell}>
                          <span style={{...S.avatar,background:c.color,width:26,height:26,fontSize:10,flexShrink:0,margin:0}}>{c.avatar}</span>
                          <div style={{minWidth:0}}>
                            <div style={S.crewCellName}>{c.name.split(" ")[0]}</div>
                            <div style={{fontSize:8,color:C.muted,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{c.role.split(" ").slice(-1)[0]}</div>
                            {cs?.danger>0&&<div style={{fontSize:7,color:C.coral,fontWeight:700}}>⚠ {cs.danger}</div>}
                          </div>
                        </div>
                        {/* Day cells */}
                        {weekDays.map(({date,key},wi)=>{
                          const dayShifts=(shifts[key]||[]).filter(s=>s.crewId===c.id);
                          const isDropping=dropTarget&&dropTarget!=="trash"&&dropTarget.crewId===c.id&&dropTarget.key===key;
                          // Next day key for sideways copy
                          const nextKey=wi<6?weekDays[wi+1].key:addDays(key,1);
                          return(
                            <div key={key}
                              style={{...S.rosterCell,...(isDropping?S.rosterCellDrop:{})}}
                              onDragOver={e=>{ e.preventDefault(); setDropTarget({crewId:c.id,key}); }}
                              onDragLeave={()=>setDropTarget(dt=>(dt&&dt!=="trash"&&dt.crewId===c.id&&dt.key===key)?null:dt)}
                              onDrop={e=>{ e.preventDefault(); handleDrop({crewId:c.id,key}); }}
                            >
                              {dayShifts.length===0&&isDragging&&<div style={S.dropHint}>+</div>}
                              {dayShifts.map(s=>(
                                <ShiftBlock key={s.id}
                                  shift={s} vessel={vessels.find(v=>v.id===s.vesselId)}
                                  onEdit={()=>setShowEditShift({...s,key})}
                                  onOvertime={()=>setShowOvertimeForm({crewId:c.id,key})}
                                  onExtend={()=>setShowExtend({shift:s,key,crewId:c.id})}
                                  onDelete={()=>deleteShift(key,s.id)}
                                  onDragStart={()=>startDragShift(s.id,key,c.id)}
                                  onDragEnd={endDrag}
                                  canEdit={can("canEditShift")}
                                  canDelete={can("canDeleteShift")}
                                  canCopy={can("canCopyShift")}
                                  canOvertime={can("canLogOvertime")}
                                  canRequest={can("canRequestSwap")||can("canRequestRelief")}
                                  onRequest={(type)=>setShowRequestForm({shift:s,key})}
                                />
                              ))}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ── MONTH GRID ── */}
            {calView==="month"&&(
              <div style={{padding:"8px 12px 12px"}}>
                <div style={S.grid}>
                  {WDAYS.map(d=><div key={d} style={S.dHdr}>{d}</div>)}
                  {cells.map((d,i)=>{
                    const hv=d&&monthViolDays.has(d);
                    return(<div key={i} style={{...S.cell,...(d===null?S.emptyCell:{}),...(isToday(d)?S.todayCell:{}),...(selDay===d?S.selCell:{}),...(hv?S.violCell:{})}} onClick={()=>d&&(setSelDay(d),setCalView("week"))}>
                      {d&&<><span style={isToday(d)?S.todayNum:S.dayNum}>{d}</span>{hv&&<span style={{fontSize:7,color:C.coral}}>⚠</span>}<div style={S.dots}>{(shifts[dk(year,month,d)]||[]).slice(0,3).map((s,j)=><span key={j} style={{...S.dot,background:s.color}}/>)}</div></>}
                    </div>);
                  })}
                </div>
                <div style={{fontSize:10,color:C.muted,marginTop:6,textAlign:"center"}}>Tap a day to open week view</div>
              </div>
            )}
          </div>
        )}

        {/* ══ MLC ══ */}
        {tab==="mlc"&&(
          <div style={S.section}>
            <div style={S.secHdr}><div style={S.secTitle}>MLC Monitor</div><div style={{display:"flex",gap:5}}><button style={S.infoBtn} onClick={()=>setShowMLCInfo(true)}>ℹ Rules</button><button style={{...S.infoBtn,background:C.teal,color:"#fff",border:"none"}} onClick={()=>setShowKS(true)}>📄 KS-0300</button></div></div>
            <div style={S.mlcSummRow}>
              <div style={{...S.mlcSumCard,borderColor:C.danger}}><div style={{color:C.danger,fontSize:26,fontWeight:800}}>{totalDanger}</div><div style={S.mlcSumLbl}>Violations</div></div>
              <div style={{...S.mlcSumCard,borderColor:C.amber}}><div style={{color:C.amber,fontSize:26,fontWeight:800}}>{totalWarn}</div><div style={S.mlcSumLbl}>Warnings</div></div>
              <div style={{...S.mlcSumCard,borderColor:C.green}}><div style={{color:C.green,fontSize:26,fontWeight:800}}>{crew.length-mlcStats.filter(c=>c.total>0).length}</div><div style={S.mlcSumLbl}>Compliant</div></div>
            </div>
            {mlcStats.map(c=>(
              <div key={c.id} style={{...S.mlcCrewCard,cursor:"pointer"}} onClick={()=>setMlcCrewSel(mlcCrewSel===c.id?null:c.id)}>
                <span style={{...S.avatar,background:c.color,width:38,height:38,fontSize:14}}>{c.avatar}</span>
                <div style={{flex:1}}><div style={S.shiftName}>{c.name}</div><div style={S.shiftMeta}>{c.role} · {vessels.find(v=>v.id===c.homeVesselId)?.name||"Unassigned"}</div></div>
                {c.danger>0&&<span style={S.dangBadge}>{c.danger} viol.</span>}
                {c.warn>0&&<span style={S.warnBadge}>{c.warn} warn.</span>}
                {c.total===0&&<span style={S.okBadge}>✓ OK</span>}
                <span style={{color:C.muted,marginLeft:4}}>{mlcCrewSel===c.id?"▲":"▼"}</span>
              </div>
            ))}
            {mlcCrewSel&&(()=>{ const viols=violations[mlcCrewSel]||[],c=crew.find(x=>x.id===mlcCrewSel); return(<div style={S.violExpand}><div style={S.violExpandHdr}>Violations — {c?.name}</div>{viols.length===0&&<div style={S.empty}>Compliant ✓</div>}{viols.map((v,i)=><div key={i} style={{...S.violRow,borderLeft:`3px solid ${v.sev==="danger"?C.danger:C.amber}`,marginBottom:7}}><div style={S.violRuleBadge(v.sev)}>{v.rule}</div><div><div style={{...S.violDetail,color:v.sev==="danger"?C.coral:C.amber,fontWeight:700}}>{{R1:"≥10h/24h",R2:"≥77h/168h",R3:"Split rest",R4:"≤14h work",R5:"≤56h avg"}[v.rule]}</div><div style={S.violDetail}>{v.detail}</div></div></div>)}<button style={{...S.infoBtn,marginTop:8,background:C.teal,color:"#fff",border:"none",width:"100%",padding:9}} onClick={()=>{setKsCrewId(mlcCrewSel);setShowKS(true);}}>📄 KS-0300</button></div>); })()}
            <div style={S.ruleCard}><div style={S.ruleCardHdr}>📋 MLC 2006 / STCW</div>{[{id:"R1",col:C.coral,txt:"≥ 10 hrs rest / 24-hr period"},{id:"R2",col:C.amber,txt:"≥ 77 hrs rest / 168-hr period"},{id:"R3",col:C.coral,txt:"Rest max 2 splits; longest ≥ 6 hrs"},{id:"R4",col:C.coral,txt:"Max 14 hrs continuous work"},{id:"R5",col:C.warn,txt:"Avg ≤ 56 hrs/week over 12 weeks"}].map(r=><div key={r.id} style={S.ruleRow}><span style={{...S.ruleBadge,background:r.col}}>{r.id}</span><span style={S.ruleTxt}>{r.txt}</span></div>)}</div>
          </div>
        )}

        {/* ══ ADMIN ══ */}
        {tab==="admin"&&(
          <div style={S.section}>
            <div style={S.secTitle}>Administration</div>
            <div style={S.adminTabGrid}>
              {[
                {id:"templates",  icon:"📋", label:"Shift Templates",  desc:"Manage premade shift types"},
                {id:"vessels",    icon:"🚢", label:"Vessels",           desc:"Add or edit your fleet"},
                {id:"depts",      icon:"🏢", label:"Departments",       desc:"Departments & positions"},
                {id:"forum_cats", icon:"💬", label:"Forum Channels",    desc:"Create & manage channels"},
                {id:"permissions",icon:"🔐", label:"Permissions",       desc:"Read / write access rules"},
                {id:"approvals",  icon:"⚖️",  label:"Approvals",         desc:"Pending swap & relief requests"},
                {id:"users",      icon:"👥", label:"Users",             desc:"Crew members & access levels"},
              ].map(s=>(
                <button key={s.id}
                  style={{...S.adminTabCard,...(adminTab===s.id?S.adminTabCardActive:{})}}
                  onClick={()=>setAdminTab(s.id)}>
                  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                    <span style={{fontSize:20}}>{s.icon}</span>
                    {s.id==="approvals"&&pendingApprovals>0&&(
                      <span style={{...S.inlineBadge,background:C.amber,color:"#000",fontSize:11}}>{pendingApprovals}</span>
                    )}
                  </div>
                  <div style={{marginTop:6,textAlign:"left"}}>
                    <div style={{fontSize:12,fontWeight:800,color:adminTab===s.id?C.foam:C.white}}>{s.label}</div>
                    <div style={{fontSize:10,color:C.muted,marginTop:2,lineHeight:1.4}}>{s.desc}</div>
                  </div>
                </button>
              ))}
            </div>

            {/* ── Templates ── */}
            {adminTab==="templates"&&(
              <div>
                <div style={S.adminHint}>Premade shifts. Drag from the palette at the top of the Roster view onto crew members to assign.</div>
                <button style={{...S.postBtn,margin:"10px 0",width:"100%"}} onClick={()=>setShowTemplateForm("new")}>+ Create Shift Template</button>
                {templates.map(t=>(
                  <div key={t.id} style={S.templateCard}>
                    <div style={{width:5,background:t.color,alignSelf:"stretch",borderRadius:"5px 0 0 5px",flexShrink:0}}/>
                    <div style={{flex:1,padding:"10px 12px"}}>
                      <div style={{fontWeight:700,fontSize:13,display:"flex",alignItems:"center",gap:6}}>{t.name}{t.isRest&&<span style={{fontSize:9,color:C.green,background:"#0D3020",borderRadius:4,padding:"1px 5px"}}>REST</span>}</div>
                      <div style={{fontSize:11,color:C.muted,marginTop:2}}>{fracToHm(t.startH)} – {fracToHm((t.startH+t.durationH)%24||24)} · {fmtDur(t.durationH)}</div>
                      {t.note&&<div style={{fontSize:10,color:C.muted,marginTop:2,fontStyle:"italic"}}>{t.note}</div>}
                    </div>
                    <button style={S.editBtnSm} onClick={()=>setShowTemplateForm(t)}>✏️</button>
                  </div>
                ))}
              </div>
            )}

            {/* ── Vessels ── */}
            {adminTab==="vessels"&&(
              <div>
                <div style={S.adminHint}>Manage your fleet of vessels. Crew can be assigned to different vessels per shift — useful for temporary workers rotating between ferries.</div>
                <button style={{...S.postBtn,marginBottom:12,width:"100%"}} onClick={()=>setShowVesselForm("new")}>+ Add Vessel</button>
                {vessels.map(v=>{
                  const vc=crew.filter(c=>c.homeVesselId===v.id);
                  const shiftCount=Object.values(shifts).reduce((a,ds)=>a+ds.filter(s=>s.vesselId===v.id).length,0);
                  return(<div key={v.id} style={S.vesselCard}><div style={S.vesselHdr}><div><div style={{fontWeight:800,fontSize:14,color:C.foam}}>🚢 {v.name}</div><div style={{fontSize:11,color:C.muted,marginTop:2}}>{v.type} · {v.flag} · {v.imo}</div></div><button style={S.editBtnSm} onClick={()=>setShowVesselForm(v)}>✏️</button></div><div style={{fontSize:10,color:C.muted,marginTop:7}}>{vc.length} home crew · {shiftCount} assigned shifts this month</div><div style={{display:"flex",gap:4,marginTop:5,flexWrap:"wrap"}}>{vc.map(c=><span key={c.id} style={{...S.avatar,background:c.color,width:24,height:24,fontSize:9,margin:0}}>{c.avatar}</span>)}</div></div>);
                })}
              </div>
            )}

            {/* ── Departments ── */}
            {adminTab==="depts"&&(
              <DepartmentsAdmin departments={departments} setDepartments={setDepartments} showToast={showToast}/>
            )}

            {/* ── Forum Categories ── */}
            {adminTab==="forum_cats"&&(
              <ForumCategoriesAdmin forumChannels={forumChannels} setForumChannels={setForumChannels} forumChannel={forumChannel} setForumChannel={setForumChannel} showToast={showToast}/>
            )}

            {/* ── Permissions ── */}
            {adminTab==="permissions"&&(
              <PermissionsAdmin policies={policies} setPolicies={setPolicies}/>
            )}

            {/* ── Approvals ── */}
            {adminTab==="approvals"&&(
              <div>
                {approvals.length===0&&<div style={S.empty}>No requests.</div>}
                {approvals.map(q=>(
                  <div key={q.id} style={{...S.approvalCard,opacity:q.status!=="pending"?.6:1}}>
                    <div style={S.approvalHdr}><span style={{fontWeight:800,color:q.type==="swap"?C.purple:C.amber,fontSize:12}}>{q.type==="swap"?"↔️ Swap":"🔄 Relief"}</span><span style={{...S.statusBadge,background:q.status==="pending"?"#3A2010":q.status==="approved"?"#0D3020":"#3A1010",color:q.status==="pending"?C.amber:q.status==="approved"?C.green:C.coral}}>{q.status[0].toUpperCase()+q.status.slice(1)}</span></div>
                    <div style={{fontSize:13,marginBottom:4}}><span style={{color:C.foam,fontWeight:700}}>{q.requestedByName}</span>{q.targetName&&<span style={{color:C.muted}}> → {q.targetName}</span>}</div>
                    <div style={{fontSize:11,color:C.muted}}>Shift A: {q.shiftA.label} · {fmtKey(q.shiftA.key)}</div>
                    {q.shiftB&&<div style={{fontSize:11,color:C.muted}}>Shift B: {q.shiftB.label} · {fmtKey(q.shiftB.key)}</div>}
                    {q.note&&<div style={{fontSize:11,color:C.muted,fontStyle:"italic",marginTop:2}}>"{q.note}"</div>}
                    <div style={{display:"flex",alignItems:"center",gap:7,marginTop:8}}>
                      <span style={{fontSize:11,color:q.mlcOk?C.green:C.coral,fontWeight:700}}>{q.mlcOk?"✅ MLC OK":"⚠️ MLC Risk"}</span>
                      {q.status==="pending"&&<><button style={{...S.acceptBtn,flex:1}} onClick={()=>approveRequest(q.id)}>✓ Approve</button><button style={{...S.acceptBtn,flex:1,background:C.danger}} onClick={()=>denyRequest(q.id)}>✕ Deny</button></>}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* ── Users ── */}
            {adminTab==="users"&&(
              <div>
                {ME.perm==="admin"&&<button style={{...S.postBtn,marginBottom:12,width:"100%"}} onClick={()=>setShowInvite(true)}>+ Add Crew Member</button>}
                {crew.map(c=>(
                  <div key={c.id} style={S.adminCrewCard}>
                    <span style={{...S.avatar,background:c.color,width:36,height:36,fontSize:13}}>{c.avatar}</span>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{fontSize:13,fontWeight:700}}>{c.name}{c.id===ME.id&&<span style={{color:C.muted,fontSize:10}}> (you)</span>}</div>
                      <div style={{fontSize:10,color:C.sky,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{c.email}</div>
                      <div style={{fontSize:10,color:C.muted}}>{c.role} · {vessels.find(v=>v.id===c.homeVesselId)?.name||"No home vessel"}</div>
                    </div>
                    <div style={{display:"flex",flexDirection:"column",gap:4,alignItems:"flex-end",flexShrink:0}}>
                      <select style={S.permSel} value={c.perm} onChange={e=>updatePermission(c.id,e.target.value)} disabled={c.id===ME.id}><option value="read">Read</option><option value="write">Write</option><option value="admin">Admin</option></select>
                      {c.id!==ME.id&&<button style={S.removeUserBtn} onClick={()=>removeMember(c.id)}>Remove</button>}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ══ DIRECTORY ══ */}
        {tab==="directory"&&(
          <div style={S.section}>
            <div style={S.secHdr}><div style={S.secTitle}>Crew Directory</div></div>

            {/* Search */}
            <input
              style={{...S.inp,marginBottom:10}}
              placeholder="🔍  Search by name, email or phone…"
              value={dirSearch}
              onChange={e=>setDirSearch(e.target.value)}
            />

            {/* Filters */}
            <div style={{display:"flex",gap:6,marginBottom:8,flexWrap:"wrap"}}>
              <select style={{...S.filterSel,flex:1}} value={dirVessel} onChange={e=>setDirVessel(e.target.value)}>
                <option value="all">All Vessels</option>
                {vessels.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
              <select style={{...S.filterSel,flex:1}} value={dirDept} onChange={e=>{setDirDept(e.target.value);setDirPosition("all");}}>
                <option value="all">All Departments</option>
                {departments.map(d=><option key={d.id} value={d.id}>{d.icon} {d.name}</option>)}
              </select>
            </div>
            <div style={{marginBottom:12}}>
              <select style={{...S.filterSel,width:"100%"}} value={dirPosition} onChange={e=>setDirPosition(e.target.value)}>
                <option value="all">All Positions</option>
                {(dirDept==="all"
                  ? departments.flatMap(d=>d.positions)
                  : (departments.find(d=>d.id===dirDept)?.positions||[])
                ).map(p=><option key={p} value={p}>{p}</option>)}
              </select>
            </div>

            {/* Results */}
            {(()=>{
              const q=dirSearch.toLowerCase();
              const filtered=crew.filter(c=>{
                if(dirVessel!=="all"&&c.homeVesselId!==dirVessel) return false;
                if(dirDept!=="all"&&c.deptId!==dirDept) return false;
                if(dirPosition!=="all"&&c.role!==dirPosition) return false;
                if(q&&!c.name.toLowerCase().includes(q)&&!(c.email||"").toLowerCase().includes(q)&&!(c.phone||"").includes(q)) return false;
                return true;
              });
              if(filtered.length===0) return <div style={S.empty}>No crew members match these filters.</div>;
              return filtered.map(c=>{
                const vessel=vessels.find(v=>v.id===c.homeVesselId);
                const dept=departments.find(d=>d.id===c.deptId);
                const expanded=dirExpanded===c.id;
                const hasViol=(mlcStats.find(s=>s.id===c.id)?.danger||0)>0;
                return(
                  <div key={c.id} style={{...S.dirCard,...(expanded?{border:`1px solid ${C.sky}`}:{})}} onClick={()=>setDirExpanded(expanded?null:c.id)}>
                    {/* Card header — always visible */}
                    <div style={{display:"flex",alignItems:"center",gap:12}}>
                      <span style={{...S.avatar,background:c.color,width:46,height:46,fontSize:17,flexShrink:0}}>{c.avatar}</span>
                      <div style={{flex:1,minWidth:0}}>
                        <div style={{fontSize:14,fontWeight:800,color:C.foam,display:"flex",alignItems:"center",gap:6}}>
                          {c.name}
                          {hasViol&&<span style={{fontSize:10,color:C.coral,fontWeight:700}}>⚠️ MLC</span>}
                        </div>
                        <div style={{fontSize:12,color:C.muted,marginTop:1}}>{c.role}</div>
                        <div style={{display:"flex",gap:6,marginTop:4,flexWrap:"wrap"}}>
                          {dept&&<span style={{fontSize:10,fontWeight:700,color:dept.color,background:"rgba(0,0,0,.25)",borderRadius:5,padding:"1px 6px"}}>{dept.icon} {dept.name}</span>}
                          {vessel
                            ? <span style={{fontSize:10,color:C.sky,background:"rgba(0,0,0,.2)",borderRadius:5,padding:"1px 6px"}}>🚢 {vessel.name.replace("MV ","")}</span>
                            : <span style={{fontSize:10,color:C.muted,background:"rgba(0,0,0,.2)",borderRadius:5,padding:"1px 6px"}}>No fixed vessel</span>
                          }
                        </div>
                      </div>
                      <span style={{color:C.muted,fontSize:14,flexShrink:0}}>{expanded?"▲":"▼"}</span>
                    </div>

                    {/* Expanded contact details */}
                    {expanded&&(
                      <div style={{marginTop:12,paddingTop:12,borderTop:`1px solid ${C.ocean}`,display:"flex",flexDirection:"column",gap:8}}>
                        <div style={{display:"grid",gridTemplateColumns:"auto 1fr",gap:"5px 12px",fontSize:12}}>
                          <span style={{color:C.muted}}>📧 Email</span>
                          <a href={`mailto:${c.email}`} style={{color:C.sky,textDecoration:"none"}} onClick={e=>e.stopPropagation()}>{c.email||"—"}</a>
                          <span style={{color:C.muted}}>📱 Phone</span>
                          <a href={`tel:${c.phone}`} style={{color:C.sky,textDecoration:"none"}} onClick={e=>e.stopPropagation()}>{c.phone||"—"}</a>
                          <span style={{color:C.muted}}>🧭 Position</span>
                          <span style={{color:C.white}}>{c.role}</span>
                          <span style={{color:C.muted}}>🏢 Department</span>
                          <span style={{color:C.white}}>{dept?.name||"—"}</span>
                          <span style={{color:C.muted}}>🚢 Home Vessel</span>
                          <span style={{color:C.white}}>{vessel?.name||"No fixed vessel"}</span>
                        </div>
                        {/* Quick action buttons */}
                        <div style={{display:"flex",gap:7,marginTop:4}}>
                          <a href={`mailto:${c.email}`} style={{...S.dirActionBtn,background:C.steel,textDecoration:"none",textAlign:"center"}} onClick={e=>e.stopPropagation()}>✉️ Email</a>
                          {c.phone&&<a href={`tel:${c.phone}`} style={{...S.dirActionBtn,background:C.green,textDecoration:"none",textAlign:"center"}} onClick={e=>e.stopPropagation()}>📱 Call</a>}
                        </div>
                      </div>
                    )}
                  </div>
                );
              });
            })()}
            <div style={{height:20}}/>
          </div>
        )}

        {/* ══ FORUM ══ */}
        {tab==="forum"&&(
          <div style={S.section}>
            <div style={S.secHdr}><div style={S.secTitle}>Forum</div></div>
            <div style={S.filterRow}>{forumChannels.map(ch=><button key={ch.id} style={{...S.chip,...(forumChannel===ch.id?S.chipActive:{})}} onClick={()=>setForumChannel(ch.id)}>{ch.icon} {ch.label}</button>)}</div>
            <div style={S.composer}>
              <span style={{...S.avatar,background:ME.color,width:30,height:30,fontSize:11,flexShrink:0}}>{ME.avatar}</span>
              <div style={{flex:1,display:"flex",flexDirection:"column",gap:6}}>
                <textarea style={S.composerInput} placeholder={`Post to #${forumChannel}…`} value={newPostText} onChange={e=>setNewPostText(e.target.value)} rows={2}/>
                {postImage&&(
                  <div style={{position:"relative",display:"inline-block"}}>
                    <img src={postImage} alt="attachment" style={{maxWidth:"100%",maxHeight:120,borderRadius:8,objectFit:"cover"}}/>
                    <button onClick={()=>setPostImage(null)} style={{position:"absolute",top:4,right:4,background:"rgba(0,0,0,.6)",border:"none",color:"#fff",borderRadius:"50%",width:20,height:20,cursor:"pointer",fontSize:12,lineHeight:1}}>✕</button>
                  </div>
                )}
                <div style={{display:"flex",gap:7,justifyContent:"space-between",alignItems:"center"}}>
                  <label style={{...S.infoBtn,cursor:"pointer",fontSize:11,padding:"5px 10px"}}>
                    📎 Photo
                    <input type="file" accept="image/*" style={{display:"none"}} onChange={e=>{
                      const file=e.target.files[0]; if(!file) return;
                      const reader=new FileReader();
                      reader.onload=ev=>setPostImage(ev.target.result);
                      reader.readAsDataURL(file);
                      e.target.value="";
                    }}/>
                  </label>
                  <button style={{...S.postBtn,padding:"5px 20px",...(!newPostText.trim()&&!postImage?{opacity:.4}:{})}} onClick={submitPost}>Post</button>
                </div>
              </div>
            </div>
            {channelPosts.length===0&&<div style={S.empty}>No posts yet.</div>}
            {channelPosts.map(post=>(
              <div key={post.id} style={{...S.forumCard,...(post.pinned?{border:`1px solid ${C.amber}`}:{})}}>
                {post.pinned&&<div style={S.pinnedBadge}>📌 Pinned</div>}
                <div style={S.forumPostHdr}>
                  <span style={{...S.avatar,background:post.authorColor,width:30,height:30,fontSize:11,flexShrink:0}}>{post.authorAvatar}</span>
                  <div style={{flex:1}}><div style={{fontSize:13,fontWeight:700,color:C.foam}}>{post.authorName}</div><div style={{fontSize:10,color:C.muted}}>{post.timestamp}</div></div>
                  {ME.perm==="admin"&&<div style={{display:"flex",gap:4}}><button style={S.forumActionBtn} onClick={()=>togglePin(post.id)}>{post.pinned?"📌":"📍"}</button><button style={S.forumActionBtn} onClick={()=>deletePost(post.id)}>🗑</button></div>}
                </div>
                {post.text&&<div style={S.forumText}>{post.text}</div>}
                {post.image&&<img src={post.image} alt="attachment" style={{maxWidth:"100%",borderRadius:8,marginBottom:8,display:"block",maxHeight:220,objectFit:"cover"}}/>}
                {post.replies.length>0&&<div style={S.repliesWrap}><button style={S.repliesToggle} onClick={()=>setExpandedPost(expandedPost===post.id?null:post.id)}>💬 {post.replies.length} {post.replies.length===1?"reply":"replies"} {expandedPost===post.id?"▲":"▼"}</button>{expandedPost===post.id&&post.replies.map(r=><div key={r.id} style={S.replyCard}><span style={{...S.avatar,background:r.authorColor,width:24,height:24,fontSize:9,flexShrink:0}}>{r.authorAvatar}</span><div><div style={{fontSize:11,fontWeight:700,color:C.foam}}>{r.authorName} <span style={{color:C.muted,fontWeight:400}}>{r.timestamp}</span></div><div style={{fontSize:12,marginTop:2}}>{r.text}</div></div></div>)}</div>}
                {replyTo===post.id?<div style={{display:"flex",gap:6,marginTop:7,alignItems:"flex-end"}}><textarea style={{...S.composerInput,flex:1,fontSize:12}} placeholder="Reply…" value={replyText} onChange={e=>setReplyText(e.target.value)} rows={2}/><div style={{display:"flex",flexDirection:"column",gap:4}}><button style={{...S.postBtn,padding:"5px 10px",fontSize:12}} onClick={()=>submitReply(post.id)}>Send</button><button style={{...S.infoBtn,fontSize:12,padding:"4px 8px"}} onClick={()=>setReplyTo(null)}>✕</button></div></div>:<button style={S.replyBtn} onClick={()=>{setReplyTo(post.id);setExpandedPost(post.id);}}>↩ Reply</button>}
              </div>
            ))}
            <div style={{height:20}}/>
          </div>
        )}

        {/* ══ NOTIFICATIONS ══ */}
        {tab==="notifications"&&(
          <div style={S.section}>
            <div style={S.secHdr}>
              <div style={S.secTitle}>Notifications</div>
              <div style={{display:"flex",gap:7}}>
                {unread>0&&<button style={S.markReadBtn} onClick={()=>setNotifs(n=>n.map(x=>({...x,read:true})))}>Mark all read</button>}
                <button style={{...S.markReadBtn,borderColor:C.sky,color:C.sky}} onClick={()=>setShowNotifSettings(true)}>⚙️ Settings</button>
              </div>
            </div>
            {notifs.map(n=><div key={n.id} style={{...S.notifCard,...(n.read?S.notifRead:{}),borderLeft:`4px solid ${n.kind==="mlc"?C.danger:n.kind==="approval"?C.amber:C.sky}`}}><span style={{fontSize:18}}>{n.kind==="mlc"?"🚨":n.kind==="approval"?"⚖️":"📅"}</span><div style={{flex:1}}><div style={{fontSize:13}}>{n.msg}</div><div style={{fontSize:10,color:C.muted,marginTop:2}}>{n.time}</div></div>{!n.read&&<span style={S.unreadDot}/>}</div>)}
          </div>
        )}
      </main>

      {/* Bottom nav */}
      <nav style={S.bnav}>
        {[{id:"roster",icon:"📅",label:"Roster"},{id:"directory",icon:"👤",label:"Crew"},{id:"mlc",icon:"⚖️",label:"MLC",badge:totalDanger+totalWarn},...(ME.perm==="admin"?[{id:"admin",icon:"🛡️",label:"Admin",badge:pendingApprovals}]:[]),{id:"forum",icon:"💬",label:"Forum"},{id:"notifications",icon:"🔔",label:"Alerts",badge:unread}].map(item=>(
          <button key={item.id} style={{...S.bnavItem,...(tab===item.id?S.bnavActive:{})}} onClick={()=>setTab(item.id)}>
            <span style={{fontSize:18}}>{item.icon}</span>
            {item.badge>0&&<span style={{...S.badge,background:item.id==="mlc"?C.danger:item.id==="admin"?C.amber:C.coral}}>{item.badge}</span>}
            <span style={{fontSize:9,fontWeight:600}}>{item.label}</span>
          </button>
        ))}
      </nav>

      {/* ══ Modals ══ */}
      {pendingDrop&&(
        <Modal title="Choose Vessel for This Shift" onClose={()=>setPendingDrop(null)}>
          <VesselPickerForDrop
            drop={pendingDrop}
            vessels={vessels}
            crew={crew}
            onConfirm={(vesselId)=>doAssignShift({...pendingDrop,vesselId})}
            onCancel={()=>setPendingDrop(null)}
          />
        </Modal>
      )}
      {showRequestForm&&(
        <Modal title="Submit Request" onClose={()=>setShowRequestForm(null)}>
          <ShiftRequestForm
            shift={showRequestForm.shift}
            shiftKey={showRequestForm.key}
            crew={crew}
            vessels={vessels}
            shifts={shifts}
            onSubmit={submitRequest}
            canSwap={can("canRequestSwap")}
            canRelief={can("canRequestRelief")}
          />
        </Modal>
      )}
      {showOvertimeForm&&<Modal title="Log Overtime" onClose={()=>setShowOvertimeForm(null)}><OvertimeForm vessels={vessels} onSave={logOvertime}/></Modal>}
      {showEditShift&&<Modal title="Edit Shift" onClose={()=>setShowEditShift(null)}><EditShiftForm shift={showEditShift} crew={crew} vessels={vessels} onSave={saveEditShift} onDelete={()=>deleteShift(showEditShift.key,showEditShift.id)}/></Modal>}
      {showExtend&&<Modal title="Copy / Extend Shift" onClose={()=>setShowExtend(null)}><ExtendShiftForm extend={showExtend} crew={crew} onCopy={copyShiftTo}/></Modal>}
      {showTemplateForm&&<Modal title={showTemplateForm==="new"?"New Template":"Edit Template"} onClose={()=>setShowTemplateForm(null)}><TemplateForm initial={showTemplateForm==="new"?null:showTemplateForm} onSave={saveTemplate} onDelete={showTemplateForm!=="new"?()=>deleteTemplate(showTemplateForm.id):null}/></Modal>}
      {showVesselForm&&<Modal title={showVesselForm==="new"?"Add Vessel":"Edit Vessel"} onClose={()=>setShowVesselForm(null)}><VesselForm initial={showVesselForm==="new"?null:showVesselForm} onSave={saveVessel} onDelete={showVesselForm!=="new"?()=>deleteVessel(showVesselForm.id):null}/></Modal>}
      {showInvite&&<Modal title="Add Crew Member" onClose={()=>setShowInvite(false)}><InviteForm vessels={vessels} departments={departments} onSave={inviteMember}/></Modal>}
      {showMLCInfo&&<Modal title="MLC Rules" onClose={()=>setShowMLCInfo(false)}><MLCInfoContent/></Modal>}
      {showKS&&<Modal title="KS-0300 Report" onClose={()=>setShowKS(false)}><KS0300Report crew={crew} vessels={vessels} shifts={shifts} ksCrewId={ksCrewId} setKsCrewId={setKsCrewId} ksYear={ksYear} setKsYear={setKsYear} ksMonth={ksMonth} setKsMonth={setKsMonth} violations={violations}/></Modal>}
      {showNotifSettings&&<Modal title="Notification Settings" onClose={()=>setShowNotifSettings(false)}><NotifSettingsForm crewMember={crew.find(c=>c.id===ME.id)} onSave={ns=>saveNotifSettings(ME.id,ns)}/></Modal>}

      {toast&&<div style={{...S.toast,background:toast.kind==="warn"?C.warn:toast.kind==="error"?C.danger:"#2A6E4A"}}>{toast.msg}</div>}
    </div>
  );
}

// ─── ShiftBlock ────────────────────────────────────────────────────────────────
function ShiftBlock({shift,vessel,onEdit,onOvertime,onExtend,onDelete,onRequest,onDragStart,onDragEnd,
  canEdit=true,canDelete=true,canCopy=true,canOvertime=true,canRequest=true}){
  const [open,setOpen]=useState(false);
  const isDraggable = canEdit || canDelete; // only draggable if user has some write ability
  return(
    <div style={{position:"relative"}}>
      <div
        draggable={isDraggable}
        onDragStart={e=>{ if(!isDraggable){e.preventDefault();return;} e.stopPropagation(); onDragStart&&onDragStart(); }}
        onDragEnd={e=>{ e.stopPropagation(); onDragEnd&&onDragEnd(); }}
        style={{...S.shiftBlock,background:shift.color,cursor:isDraggable?"grab":"default"}}
        onClick={e=>{ e.stopPropagation(); setOpen(o=>!o); }}>
        <div style={{fontSize:9,fontWeight:800,color:"rgba(255,255,255,.92)",letterSpacing:.2,display:"flex",alignItems:"center",gap:2}}>
          {shift.isRest?"😴":shift.isOvertime?"⏰":"⚓"} {shift.label||shift.name}
        </div>
        <div style={{fontSize:8,color:"rgba(255,255,255,.7)",marginTop:1}}>{fracToHm(shift.startH)}–{fracToHm((shift.startH+shift.durationH)%24||24)}</div>
        {vessel&&<div style={{fontSize:7,color:"rgba(255,255,255,.55)",marginTop:1,overflow:"hidden",whiteSpace:"nowrap",textOverflow:"ellipsis"}}>{vessel.name.replace("MV ","")}</div>}
        <div style={{fontSize:7,color:"rgba(255,255,255,.5)"}}>{fmtDur(shift.durationH)}</div>
      </div>
      {open&&(
        <div style={S.shiftPopover} onClick={e=>e.stopPropagation()}>
          <div style={{fontSize:11,fontWeight:800,color:C.foam,marginBottom:4}}>{shift.label||shift.name}</div>
          <div style={{fontSize:10,color:C.muted,marginBottom:2}}>{fracToHm(shift.startH)} – {fracToHm((shift.startH+shift.durationH)%24||24)} · {fmtDur(shift.durationH)}</div>
          {vessel&&<div style={{fontSize:10,color:C.sky,marginBottom:6}}>🚢 {vessel.name}</div>}
          {shift.note&&<div style={{fontSize:10,color:C.muted,marginBottom:7,fontStyle:"italic"}}>{shift.note}</div>}
          <div style={{display:"flex",flexDirection:"column",gap:5}}>
            {canEdit&&    <button style={S.popBtn}                         onClick={()=>{onEdit();    setOpen(false);}}>✏️ Edit times / vessel</button>}
            {canCopy&&    <button style={{...S.popBtn,background:"#1A3D2A"}} onClick={()=>{onExtend();  setOpen(false);}}>📅 Copy / Extend</button>}
            {canOvertime&&<button style={{...S.popBtn,background:"#2A2040"}} onClick={()=>{onOvertime();setOpen(false);}}>⏰ Log overtime</button>}
            {canRequest&&(
              <div style={{borderTop:`1px solid ${C.steel}`,paddingTop:5,marginTop:2,display:"flex",flexDirection:"column",gap:4}}>
                <div style={{fontSize:9,color:C.muted,fontWeight:700,letterSpacing:.5}}>REQUEST (pending admin approval)</div>
                <button style={{...S.popBtn,background:"#2A1A40"}} onClick={()=>{onRequest("swap");    setOpen(false);}}>↔️ Request swap</button>
                <button style={{...S.popBtn,background:"#1A2A40"}} onClick={()=>{onRequest("relief");  setOpen(false);}}>🔄 Request relief</button>
                <button style={{...S.popBtn,background:"#402A10"}} onClick={()=>{onRequest("giveaway");setOpen(false);}}>🎁 Give away shift</button>
              </div>
            )}
            {canDelete&&  <button style={{...S.popBtn,background:"#3A1010"}} onClick={()=>{onDelete();  setOpen(false);}}>🗑 Delete</button>}
          </div>
          <button style={{...S.infoBtn,marginTop:7,width:"100%",textAlign:"center",fontSize:11}} onClick={()=>setOpen(false)}>Close</button>
        </div>
      )}
    </div>
  );
}

// ─── ExtendShiftForm ───────────────────────────────────────────────────────────
function ExtendShiftForm({extend,crew,onCopy}){
  const {shift,key,crewId}=extend;
  const mem=crew.find(c=>c.id===crewId);
  const [mode,setMode]=useState("nextday");
  const [startDate,setStartDate]=useState(addDays(key,1));
  const [endDate,setEndDate]=useState(addDays(key,7));

  function targetKeys(){
    if(mode==="nextday") return [addDays(key,1)];
    if(mode==="nextweek") return Array.from({length:7},(_,i)=>addDays(key,i+1));
    const keys=[]; let cur=startDate;
    while(cur<=endDate&&keys.length<60){ keys.push(cur); cur=addDays(cur,1); }
    return keys;
  }
  const tk=targetKeys();
  return(<div style={S.form}>
    <div style={S.adminHint}>Copying <strong style={{color:C.foam}}>{shift.label||shift.name}</strong> for {mem?.name}<br/><span style={{fontSize:10}}>From {fmtKey(key)}</span></div>
    <label style={S.lbl}>Copy to</label>
    <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
      {[{id:"nextday",l:"📅 Next day"},{id:"nextweek",l:"📅 Next 7 days"},{id:"custom",l:"📅 Date range"}].map(m=>(
        <button key={m.id} style={{...S.chip,flex:1,...(mode===m.id?S.chipActive:{})}} onClick={()=>setMode(m.id)}>{m.l}</button>
      ))}
    </div>
    {mode==="custom"&&<div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
      <div><label style={S.lbl}>From</label><input type="date" style={S.inp} value={startDate} onChange={e=>setStartDate(e.target.value)}/></div>
      <div><label style={S.lbl}>To</label><input type="date" style={S.inp} value={endDate} onChange={e=>setEndDate(e.target.value)}/></div>
    </div>}
    <div style={{...S.presetInfo,background:"#0D2030",border:`1px solid ${C.sky}`,color:C.foam}}>
      Will copy to <strong>{tk.length}</strong> day{tk.length!==1?"s":""}: {tk.slice(0,3).map(fmtKey).join(", ")}{tk.length>3?` +${tk.length-3} more`:""}
    </div>
    <button style={S.saveBtn} onClick={()=>onCopy(shift,key,tk)}>Copy Shift to {tk.length} Day{tk.length!==1?"s":""}</button>
  </div>);
}

// ─── OvertimeForm ──────────────────────────────────────────────────────────────
function OvertimeForm({vessels,onSave}){
  const [startHM,setStartHM]=useState("18:00");
  const [endHM,setEndHM]=useState("20:00");
  const [note,setNote]=useState("");
  const [vesselId,setVesselId]=useState(vessels[0]?.id||"");
  const startF=hmToFrac(startHM),endF=hmToFrac(endHM),durF=durBetween(startF,endF);
  const valid=durF>0&&durF<=24;
  return(<div style={S.form}>
    <div style={S.adminHint}>Log additional working hours beyond your assigned shift. These count toward MLC work limits and will be flagged if limits are exceeded.</div>
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
      <div><label style={S.lbl}>Start</label><input type="time" style={S.inp} value={startHM} onChange={e=>setStartHM(e.target.value)}/></div>
      <div><label style={S.lbl}>End</label><input type="time" style={S.inp} value={endHM} onChange={e=>setEndHM(e.target.value)}/></div>
    </div>
    <div style={{...S.presetInfo,background:valid?"#0D2010":"#2A0A0A",border:`1px solid ${valid?C.green:C.danger}`,color:valid?C.green:C.coral,fontWeight:700,textAlign:"center"}}>{valid?`⏰ ${startHM} → ${endHM} = ${fmtDur(durF)} overtime`:"⚠️ Invalid time range"}</div>
    <label style={S.lbl}>Vessel</label>
    <select style={S.inp} value={vesselId} onChange={e=>setVesselId(e.target.value)}>
      <option value="">— No vessel —</option>
      {vessels.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
    </select>
    <label style={S.lbl}>Reason</label>
    <input style={S.inp} value={note} onChange={e=>setNote(e.target.value)} placeholder="e.g. Emergency repair, cargo ops…"/>
    <button style={{...S.saveBtn,opacity:valid?1:.4}} onClick={()=>valid&&onSave({startHM,endHM,note,vesselId})}>Log Overtime</button>
  </div>);
}

// ─── EditShiftForm ─────────────────────────────────────────────────────────────
function EditShiftForm({shift,crew,vessels,onSave,onDelete}){
  const [startHM,setStartHM]=useState(fracToHm(shift.startH));
  const [endHM,setEndHM]=useState(fracToHm((shift.startH+shift.durationH)%24||24));
  const [note,setNote]=useState(shift.note||"");
  const [isRest,setIsRest]=useState(shift.isRest||false);
  const [vesselId,setVesselId]=useState(shift.vesselId||vessels[0]?.id||"");
  const startF=hmToFrac(startHM),endF=hmToFrac(endHM),durF=durBetween(startF,endF);
  const valid=durF>0&&durF<=24;
  const mem=crew.find(c=>c.id===shift.crewId);
  return(<div style={S.form}>
    <div style={S.adminHint}>Editing: <strong style={{color:C.foam}}>{shift.label||shift.name}</strong> for {mem?.name}</div>
    <label style={S.lbl}>Vessel for this shift</label>
    <select style={S.inp} value={vesselId} onChange={e=>setVesselId(e.target.value)}>
      <option value="">— No vessel —</option>
      {vessels.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
    </select>
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
      <div><label style={S.lbl}>Start</label><input type="time" style={S.inp} value={startHM} onChange={e=>setStartHM(e.target.value)}/></div>
      <div><label style={S.lbl}>End</label><input type="time" style={S.inp} value={endHM} onChange={e=>setEndHM(e.target.value)}/></div>
    </div>
    <div style={{...S.presetInfo,background:valid?"#0D2010":"#2A0A0A",border:`1px solid ${valid?C.green:C.danger}`,color:valid?C.green:C.coral,fontWeight:700,textAlign:"center"}}>{valid?`⏱ ${startHM} → ${endHM} = ${fmtDur(durF)}`:"⚠️ Invalid range"}</div>
    <div style={{display:"flex",gap:7}}><button style={{...S.chip,flex:1,...(!isRest?S.chipActive:{})}} onClick={()=>setIsRest(false)}>⚓ Work</button><button style={{...S.chip,flex:1,...(isRest?{...S.chipActive,background:C.green}:{})}} onClick={()=>setIsRest(true)}>😴 Rest</button></div>
    <label style={S.lbl}>Note</label>
    <input style={S.inp} value={note} onChange={e=>setNote(e.target.value)} placeholder="Optional note"/>
    <div style={{display:"flex",gap:7,marginTop:4}}>
      <button style={{...S.saveBtn,flex:1,opacity:valid?1:.4}} onClick={()=>valid&&onSave({...shift,startH:startF,durationH:durF,isRest,note,vesselId})}>Update Shift</button>
      <button style={{...S.saveBtn,background:C.danger,flexShrink:0}} onClick={onDelete}>🗑</button>
    </div>
  </div>);
}

// ─── TemplateForm ──────────────────────────────────────────────────────────────
function TemplateForm({initial,onSave,onDelete}){
  const [name,setName]=useState(initial?.name||"");
  const [startHM,setStartHM]=useState(fracToHm(initial?.startH??6));
  const [endHM,setEndHM]=useState(fracToHm(initial?.startH!=null?(initial.startH+initial.durationH)%24||24:18));
  const [isRest,setIsRest]=useState(initial?.isRest||false);
  const [color,setColor]=useState(initial?.color||"#3D8FBF");
  const [note,setNote]=useState(initial?.note||"");
  const startF=hmToFrac(startHM),endF=hmToFrac(endHM),durF=durBetween(startF,endF);
  const valid=name.trim()&&durF>0&&durF<=24;
  return(<div style={S.form}>
    <div style={S.adminHint}>Define a reusable shift. Drag it from the palette in Roster view directly onto a crew member to instantly assign.</div>
    <label style={S.lbl}>Name</label>
    <input style={S.inp} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Day Watch, Night Watch, Port Duty…"/>
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
      <div><label style={S.lbl}>Start</label><input type="time" style={S.inp} value={startHM} onChange={e=>setStartHM(e.target.value)}/></div>
      <div><label style={S.lbl}>End</label><input type="time" style={S.inp} value={endHM} onChange={e=>setEndHM(e.target.value)}/></div>
    </div>
    <div style={{...S.presetInfo,border:`1px solid ${valid&&durF>0?color:C.danger}`,color:valid&&durF>0?C.white:C.coral,fontWeight:700,textAlign:"center"}}>{durF>0?`⏱ ${startHM} → ${endHM} = ${fmtDur(durF)}`:"⚠️ Invalid"}</div>
    <div style={{display:"flex",gap:7}}><button style={{...S.chip,flex:1,...(!isRest?S.chipActive:{})}} onClick={()=>setIsRest(false)}>⚓ Work Shift</button><button style={{...S.chip,flex:1,...(isRest?{...S.chipActive,background:C.green}:{})}} onClick={()=>setIsRest(true)}>😴 Rest Period</button></div>
    <label style={S.lbl}>Color</label>
    <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>{COLOR_OPTS.map(o=><div key={o.v} title={o.l} style={{width:28,height:28,borderRadius:6,background:o.v,cursor:"pointer",border:color===o.v?`3px solid ${C.foam}`:"3px solid transparent",boxSizing:"border-box"}} onClick={()=>setColor(o.v)}/>)}</div>
    <label style={S.lbl}>Description</label>
    <input style={S.inp} value={note} onChange={e=>setNote(e.target.value)} placeholder="Short description"/>
    <div style={{display:"flex",gap:7,marginTop:4}}>
      <button style={{...S.saveBtn,flex:1,opacity:valid?1:.4}} onClick={()=>valid&&onSave({id:initial?.id||"new",name,startH:startF,durationH:durF,isRest,color,note})}>{initial?"Update":"Create"} Template</button>
      {onDelete&&<button style={{...S.saveBtn,background:C.danger,flexShrink:0}} onClick={onDelete}>🗑</button>}
    </div>
  </div>);
}

// ─── VesselForm ────────────────────────────────────────────────────────────────
function VesselForm({initial,onSave,onDelete}){
  const [name,setName]=useState(initial?.name||"");
  const [imo,setImo]=useState(initial?.imo||"");
  const [flag,setFlag]=useState(initial?.flag||"NOR");
  const [type,setType]=useState(initial?.type||"Ferry");
  const TYPES=["Ferry","Cargo","Tanker","Bulk Carrier","RoPax","Offshore","Tug","Other"];
  const FLAGS=["NOR","SWE","DNK","FIN","GBR","DEU","NLD","PAN","LBR","MLT"];
  const valid=name.trim().length>0;
  return(<div style={S.form}>
    <label style={S.lbl}>Vessel Name</label>
    <input style={S.inp} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. MV Fjord Queen"/>
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
      <div><label style={S.lbl}>IMO Number</label><input style={S.inp} value={imo} onChange={e=>setImo(e.target.value)} placeholder="IMO1234567"/></div>
      <div><label style={S.lbl}>Flag State</label><select style={S.inp} value={flag} onChange={e=>setFlag(e.target.value)}>{FLAGS.map(f=><option key={f}>{f}</option>)}</select></div>
    </div>
    <label style={S.lbl}>Vessel Type</label>
    <select style={S.inp} value={type} onChange={e=>setType(e.target.value)}>{TYPES.map(t=><option key={t}>{t}</option>)}</select>
    <div style={{display:"flex",gap:7,marginTop:4}}>
      <button style={{...S.saveBtn,flex:1,opacity:valid?1:.4}} onClick={()=>valid&&onSave({id:initial?.id||"new",name,imo,flag,type})}>{initial?"Update":"Add"} Vessel</button>
      {onDelete&&<button style={{...S.saveBtn,background:C.danger,flexShrink:0}} onClick={onDelete}>🗑 Delete</button>}
    </div>
  </div>);
}

// ─── InviteForm ──────────────────────────────────────────────────────────────
function InviteForm({vessels,departments,onSave}){
  const depts = departments && departments.length ? departments : SEED_DEPARTMENTS;
  const [name,    setName]    = useState("");
  const [email,   setEmail]   = useState("");
  const [phone,   setPhone]   = useState("");
  const [deptId,  setDeptId]  = useState(depts[0]?.id||"");
  const [role,    setRole]    = useState(depts[0]?.positions?.[0]||ROLES[0]);
  const [vesselId,setVesselId]= useState("");
  const [perm,    setPerm]    = useState("write");

  function handleDeptChange(id){
    setDeptId(id);
    const dept=depts.find(d=>d.id===id);
    if(dept?.positions?.length) setRole(dept.positions[0]);
    else setRole("");
  }

  const selectedDept=depts.find(d=>d.id===deptId);
  const positionOptions=selectedDept?.positions||[];
  const ok=name.trim().length>1&&email.includes("@")&&email.includes(".");

  return(<div style={S.form}>
    <div style={S.adminHint}>Fill in the crew member's details. Home vessel is optional — flex workers can be assigned to any vessel per shift.</div>
    <label style={S.lbl}>Full Name</label>
    <input style={S.inp} value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Anna Lindström"/>
    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
      <div>
        <label style={S.lbl}>Email Address</label>
        <input style={S.inp} type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="crew@example.com"/>
      </div>
      <div>
        <label style={S.lbl}>Phone Number</label>
        <input style={S.inp} type="tel" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+47 900 00 000"/>
      </div>
    </div>
    <label style={S.lbl}>Department</label>
    <select style={S.inp} value={deptId} onChange={e=>handleDeptChange(e.target.value)}>
      {depts.map(d=><option key={d.id} value={d.id}>{d.icon} {d.name}</option>)}
    </select>
    <label style={S.lbl}>Position / Role</label>
    <select style={S.inp} value={role} onChange={e=>setRole(e.target.value)}>
      {positionOptions.length===0
        ? <option value="">— Add positions to this department first —</option>
        : positionOptions.map(p=><option key={p} value={p}>{p}</option>)
      }
    </select>
    {positionOptions.length===0&&<div style={{...S.presetInfo,border:`1px solid ${C.amber}`,color:C.amber}}>⚠ This department has no positions yet. Go to Admin → Departments to add positions first.</div>}
    <label style={S.lbl}>Home Vessel (optional)</label>
    <select style={S.inp} value={vesselId} onChange={e=>setVesselId(e.target.value)}>
      <option value="">— No fixed vessel (flex/temporary worker) —</option>
      {vessels.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
    </select>
    <label style={S.lbl}>Permission Level</label>
    <select style={S.inp} value={perm} onChange={e=>setPerm(e.target.value)}>
      <option value="read">Read — view only</option>
      <option value="write">Write — add/edit own shifts & log overtime</option>
      <option value="admin">Admin — full access</option>
    </select>
    <div style={S.presetInfo}>📧 One-tap join link — no registration form required.</div>
    <button style={{...S.saveBtn,opacity:(ok&&positionOptions.length>0)?1:.5}} onClick={()=>ok&&positionOptions.length>0&&onSave(name,email,role,vesselId||null,perm,phone,deptId)}>Add Crew Member</button>
  </div>);
}

// ─── NotifSettingsForm: per-user notification preferences ─────────────────────
function NotifSettingsForm({crewMember,onSave}){
  const [settings,setSettings]=useState(crewMember?.notifSettings||defaultNotifs());
  function toggle(id){ setSettings(s=>({...s,[id]:!s[id]})); }
  return(<div style={S.form}>
    <div style={S.adminHint}>Choose which events trigger notifications for you. Changes apply immediately.</div>
    {NOTIF_OPTIONS.map(opt=>(
      <div key={opt.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"10px 14px",background:C.ocean,borderRadius:9,cursor:"pointer"}} onClick={()=>toggle(opt.id)}>
        <span style={{fontSize:13}}>{opt.label}</span>
        <div style={{...S.toggleTrack,...(settings[opt.id]?S.toggleTrackOn:{})}}>
          <div style={{...S.toggleThumb,...(settings[opt.id]?S.toggleThumbOn:{})}}/>
        </div>
      </div>
    ))}
    <button style={S.saveBtn} onClick={()=>onSave(settings)}>Save Notification Settings</button>
  </div>);
}

// ─── MLCInfoContent ────────────────────────────────────────────────────────────
function MLCInfoContent(){return(<div style={{display:"flex",flexDirection:"column",gap:9}}>{[{r:"R1",t:"≥ 10 hrs rest in any 24-hour period."},{r:"R2",t:"≥ 77 hrs rest in any 168-hour (7-day) period."},{r:"R3",t:"Max 2 rest splits per 24h; longest ≥ 6 consecutive hours."},{r:"R4",t:"Max 14 hrs continuous work between rest periods."},{r:"R5",t:"Avg work ≤ 56 hrs/week over any 12-week period."}].map(x=><div key={x.r} style={{background:C.ocean,borderRadius:10,padding:"11px 13px"}}><div style={{fontWeight:800,color:C.foam,marginBottom:3}}>{x.r}</div><div style={{color:C.muted,fontSize:13}}>{x.t}</div></div>)}<div style={{color:C.muted,fontSize:11,textAlign:"center"}}>MLC 2006 Reg. 2.3 / STCW A-VIII/1</div></div>);}


// ─── PDF Export: NMA KS-0300 ──────────────────────────────────────────────────
function generateKS0300PDF(c, vessel, rows, totalRestH, totalWorkH, dim, viols, ksMonth, ksYear){
  const MONTHS_NO = ["Januar","Februar","Mars","April","Mai","Juni","Juli","August","September","Oktober","November","Desember"];
  const hasViol = viols.length>0;
  const avgRest = (totalRestH/dim).toFixed(1);

  const rowsHTML = rows.map(row=>{
    const bad = row.restH<10 && row.workH>0;
    // Build 24-column hour grid: X = work, blank = rest
    const hourCols = Array.from({length:24},(_,h)=>{
      const working = row.shifts.some(s=>{
        const sh = Math.floor(s.startH);
        const eh = Math.ceil(s.startH+s.durationH);
        return h>=sh && h<eh;
      });
      return `<td style="background:${working?"#1A3D6E":"#E8F4EC"};border:1px solid #ccc;width:20px;height:18px;font-size:8px;text-align:center;">${working?"W":""}</td>`;
    }).join("");

    return `<tr style="background:${bad?"#FFF0F0":"#fff"}">
      <td style="border:1px solid #ccc;padding:2px 5px;font-weight:bold;color:${bad?"#C0392B":"#333"}">${row.d}</td>
      <td style="border:1px solid #ccc;padding:2px 5px;font-size:9px;color:#555">${row.shifts.length===0?"Rest (no shifts recorded)":row.shifts.map(s=>`${s.name||s.label} ${fracToHm(s.startH)}–${fracToHm((s.startH+s.durationH)%24||24)}`).join(", ")}</td>
      <td style="border:1px solid #ccc;padding:2px 5px;text-align:center;font-weight:bold;color:#1A3D6E">${row.workH>0?row.workH+"h":"—"}</td>
      <td style="border:1px solid #ccc;padding:2px 5px;text-align:center;font-weight:bold;color:${bad?"#C0392B":"#2A7A4A"}">${row.restH}h${bad?" ⚠":""}</td>
      ${hourCols}
    </tr>`;
  }).join("");

  const violsHTML = viols.length===0 
    ? '<p style="color:#2A7A4A;font-weight:bold;">✅ Ingen brudd på hviletidsbestemmelsene</p>'
    : viols.map(v=>`<p style="color:#C0392B;margin:3px 0;font-size:10px;">• [${v.rule}] ${v.detail}</p>`).join("");

  const hourHeaders = Array.from({length:24},(_,h)=>`<th style="border:1px solid #ccc;width:20px;font-size:8px;padding:1px">${String(h).padStart(2,"0")}</th>`).join("");

  const html = `<!DOCTYPE html>
<html lang="no">
<head>
<meta charset="UTF-8"/>
<title>KS-0300 Hviletidsregister – ${c?.name} – ${MONTHS_NO[ksMonth]} ${ksYear}</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #222; }
  h1 { font-size:15px; margin:0 0 2px; color:#0B1F3A; }
  h2 { font-size:12px; margin:0 0 8px; color:#2C5F8A; font-weight:normal; }
  table { border-collapse:collapse; width:100%; }
  th { background:#0B1F3A; color:#fff; padding:4px 5px; font-size:9px; border:1px solid #444; }
  .info-grid { display:grid; grid-template-columns:1fr 1fr 1fr; gap:8px; margin-bottom:12px; }
  .info-box { border:1px solid #ccc; border-radius:4px; padding:6px 10px; }
  .info-label { font-size:9px; color:#777; text-transform:uppercase; letter-spacing:.5px; }
  .info-value { font-size:12px; font-weight:bold; color:#0B1F3A; margin-top:2px; }
  .stat-grid { display:grid; grid-template-columns:1fr 1fr 1fr 1fr; gap:6px; margin-bottom:10px; }
  .stat-box { border:2px solid; border-radius:4px; padding:6px; text-align:center; }
  .stat-num { font-size:22px; font-weight:800; }
  .stat-lbl { font-size:9px; color:#777; }
  .sig-line { border-bottom:1px solid #333; margin-top:28px; margin-bottom:3px; }
  .violations { border:1px solid #C0392B; border-radius:4px; padding:8px; background:#FFF5F5; margin-bottom:10px; }
  .compliant { border:1px solid #2A7A4A; border-radius:4px; padding:8px; background:#F0FFF4; margin-bottom:10px; }
  @media print { .no-print { display:none; } }
</style>
</head>
<body>
<div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:10px;">
  <div>
    <h1>HVILETIDSREGISTER — HOURS OF REST RECORD</h1>
    <h2>Norsk Maritim Autoritet · Skjema KS-0300</h2>
  </div>
  <div style="text-align:right;font-size:9px;color:#777;">
    <div>Utstedt / Issued: ${new Date().toLocaleDateString("no-NO")}</div>
    <div>Referanse / Reference: NMA KS-0300</div>
    <div>MLC 2006 Reg. 2.3 / STCW A-VIII/1</div>
  </div>
</div>

<div class="info-grid">
  <div class="info-box"><div class="info-label">Sjømann / Seafarer</div><div class="info-value">${c?.name||"—"}</div></div>
  <div class="info-box"><div class="info-label">Stilling / Rank</div><div class="info-value">${c?.role||"—"}</div></div>
  <div class="info-box"><div class="info-label">Fartøy / Vessel</div><div class="info-value">${vessel?.name||"—"}</div></div>
  <div class="info-box"><div class="info-label">IMO-nummer</div><div class="info-value">${vessel?.imo||"—"}</div></div>
  <div class="info-box"><div class="info-label">Flaggstat / Flag State</div><div class="info-value">${vessel?.flag||"NOR"}</div></div>
  <div class="info-box"><div class="info-label">Periode / Period</div><div class="info-value">${MONTHS_NO[ksMonth]} ${ksYear}</div></div>
</div>

<div class="stat-grid">
  <div class="stat-box" style="border-color:#1A3D6E;">
    <div class="stat-num" style="color:#1A3D6E">${totalWorkH}h</div><div class="stat-lbl">Total arbeid / Total work</div>
  </div>
  <div class="stat-box" style="border-color:#2A7A4A;">
    <div class="stat-num" style="color:#2A7A4A">${totalRestH}h</div><div class="stat-lbl">Total hvile / Total rest</div>
  </div>
  <div class="stat-box" style="border-color:${Number(avgRest)>=10?"#2A7A4A":"#C0392B"};">
    <div class="stat-num" style="color:${Number(avgRest)>=10?"#2A7A4A":"#C0392B"}">${avgRest}h</div><div class="stat-lbl">Gj.snitt hvile/dag · Avg rest/day</div>
  </div>
  <div class="stat-box" style="border-color:${hasViol?"#C0392B":"#2A7A4A"};">
    <div class="stat-num" style="color:${hasViol?"#C0392B":"#2A7A4A"}">${hasViol?viols.length+"⚠":"✅"}</div><div class="stat-lbl">MLC-status</div>
  </div>
</div>

<div class="${hasViol?"violations":"compliant"}">
  <strong>MLC-samsvar / Compliance:</strong> ${violsHTML}
</div>

<div style="font-weight:bold;font-size:10px;margin-bottom:4px;color:#0B1F3A;">
  Daglig registrering · Daily Record &nbsp;|&nbsp; W = Arbeid/Work &nbsp;|&nbsp; (blank) = Hvile/Rest
</div>
<table>
  <thead><tr>
    <th style="width:28px">Dag</th>
    <th>Vakter / Shifts</th>
    <th style="width:42px">Arb.</th>
    <th style="width:42px">Hvile</th>
    ${hourHeaders}
  </tr></thead>
  <tbody>${rowsHTML}</tbody>
  <tfoot><tr style="background:#0B1F3A;color:#fff;font-weight:bold;">
    <td colspan="2" style="border:1px solid #444;padding:3px 5px;font-size:10px;">TOTALT / TOTAL (${dim} dager)</td>
    <td style="border:1px solid #444;padding:3px 5px;text-align:center">${totalWorkH}h</td>
    <td style="border:1px solid #444;padding:3px 5px;text-align:center">${totalRestH}h</td>
    <td colspan="24" style="border:1px solid #444;padding:3px 5px;font-size:9px;">Krav: ≥10t hvile/24t · ≥77t hvile/7d · Maks 14t sammenhengende arbeid · Maks 2 hvileperioder/dag</td>
  </tr></tfoot>
</table>

<div style="margin-top:16px;display:grid;grid-template-columns:1fr 1fr;gap:30px;">
  <div>
    <div class="sig-line"/><div style="font-size:10px;color:#555">Skipsfører / Master — Underskrift / Signature</div>
    <div style="font-size:9px;color:#777;margin-top:4px;">Dato / Date: _______________</div>
  </div>
  <div>
    <div class="sig-line"/><div style="font-size:10px;color:#555">Sjømann / Seafarer — Underskrift / Signature</div>
    <div style="font-size:9px;color:#777;margin-top:4px;">Dato / Date: _______________</div>
  </div>
</div>

<div style="margin-top:14px;font-size:8px;color:#aaa;border-top:1px solid #eee;padding-top:6px;">
  Dette skjemaet er i samsvar med MLC 2006 Reg. 2.3 og STCW-konvensjonen A-VIII/1. 
  Originalen oppbevares om bord. Kopi til sjømannen. / 
  This record complies with MLC 2006 Regulation 2.3 and STCW Convention A-VIII/1. 
  Original retained on board. Copy to seafarer.
</div>

<!-- To print: use browser File → Print → Save as PDF -->
</body></html>`;

  // Use Blob URL — works in sandboxed environments where window.open is blocked
  const blob = new Blob([html], {type:"text/html;charset=utf-8"});
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement("a");
  a.href     = url;
  a.download = `KS-0300_${c?.name?.replace(/\s+/g,"_")}_${MONTHS_NO[ksMonth]}_${ksYear}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(()=>URL.revokeObjectURL(url), 5000);
  return html; // also return for preview
}

// ─── KS-0300 ───────────────────────────────────────────────────────────────────
function KS0300Report({crew,vessels,shifts,ksCrewId,setKsCrewId,ksYear,setKsYear,ksMonth,setKsMonth,violations}){
  const [previewHtml, setPreviewHtml] = useState(null);
  const [previewUrl,  setPreviewUrl]  = useState(null);

  const c=crew.find(x=>x.id===ksCrewId), vessel=vessels.find(v=>v.id===c?.homeVesselId);
  const {rows,totalRestH,totalWorkH,dim}=monthlyRestSummary(shifts,ksCrewId,ksYear,ksMonth);
  const viols=violations[ksCrewId]||[], hasViol=viols.length>0;

  function handleGenerate(mode){
    const html = generateKS0300PDF(c,vessel,rows,totalRestH,totalWorkH,dim,viols,ksMonth,ksYear);
    if(mode==="preview"){
      // Create a blob URL for the iframe preview
      const blob = new Blob([html], {type:"text/html;charset=utf-8"});
      const url  = URL.createObjectURL(blob);
      if(previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(url);
      setPreviewHtml(html);
    }
    // download is handled inside generateKS0300PDF already
  }

  return(<div style={{display:"flex",flexDirection:"column",gap:9}}>

    {/* Selectors */}
    <div style={{display:"flex",gap:6}}>
      <select style={{...S.inp,flex:2}} value={ksCrewId} onChange={e=>{setKsCrewId(Number(e.target.value));setPreviewUrl(null);}}>
        {crew.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      <select style={{...S.inp,flex:1}} value={ksMonth} onChange={e=>{setKsMonth(Number(e.target.value));setPreviewUrl(null);}}>
        {MONTHS.map((m,i)=><option key={i} value={i}>{m.slice(0,3)}</option>)}
      </select>
      <select style={{...S.inp,flex:1}} value={ksYear} onChange={e=>{setKsYear(Number(e.target.value));setPreviewUrl(null);}}>
        {[ksYear-1,ksYear,ksYear+1].map(y=><option key={y} value={y}>{y}</option>)}
      </select>
    </div>

    {/* Action buttons */}
    <div style={{display:"flex",gap:8}}>
      <button style={{...S.saveBtn,flex:1,background:C.teal,fontSize:13,padding:"11px 8px"}}
        onClick={()=>handleGenerate("preview")}>
        👁 Preview Report
      </button>
      <button style={{...S.saveBtn,flex:1,background:"#1A5080",fontSize:13,padding:"11px 8px"}}
        onClick={()=>handleGenerate("download")}>
        ⬇ Download HTML
      </button>
    </div>
    <div style={S.adminHint}>
      <strong style={{color:C.foam}}>How to get a PDF:</strong> Click "Preview Report" → then use your browser's
      <strong style={{color:C.foam}}> File → Print → Save as PDF</strong> option.
      The HTML file downloaded is also print-ready — open it and print to PDF.
      Rest is auto-calculated as 24h − work hours.
    </div>

    {/* In-app iframe preview */}
    {previewUrl&&(
      <div style={{borderRadius:12,overflow:"hidden",border:`2px solid ${C.teal}`}}>
        <div style={{background:C.teal,padding:"8px 12px",display:"flex",justifyContent:"space-between",alignItems:"center"}}>
          <span style={{fontSize:12,fontWeight:700,color:"#fff"}}>📄 KS-0300 Preview — {c?.name} · {MONTHS[ksMonth]} {ksYear}</span>
          <button style={{background:"rgba(0,0,0,.3)",border:"none",color:"#fff",borderRadius:6,padding:"3px 9px",fontSize:11,cursor:"pointer"}} onClick={()=>{setPreviewUrl(null);URL.revokeObjectURL(previewUrl);}}>✕ Close</button>
        </div>
        <iframe
          src={previewUrl}
          style={{width:"100%",height:520,border:"none",background:"#fff"}}
          title="KS-0300 Preview"
          sandbox="allow-same-origin"
        />
        <div style={{background:C.dark,padding:"8px 12px",display:"flex",gap:8,justifyContent:"flex-end"}}>
          <span style={{fontSize:10,color:C.muted,flex:1,alignSelf:"center"}}>To save as PDF: use your browser's Print → Save as PDF</span>
          <button style={{...S.postBtn,fontSize:12,padding:"6px 14px"}}
            onClick={()=>handleGenerate("download")}>
            ⬇ Download HTML file
          </button>
        </div>
      </div>
    )}

    {/* Summary stats */}
    <div style={{background:C.ocean,borderRadius:11,padding:"11px 13px",border:`1px solid ${C.steel}`}}>
      <div style={{fontSize:12,fontWeight:800,color:C.foam,marginBottom:7}}>📋 KS-0300 Summary</div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:"3px 10px",fontSize:11}}>
        {[["Seafarer",c?.name],["Rank",c?.role],["Vessel",vessel?.name||"—"],["IMO",vessel?.imo||"—"],["Period",`${MONTHS[ksMonth]} ${ksYear}`],["Flag",vessel?.flag||"NOR"]].map(([k,v],i)=>[
          <div key={`k${i}`} style={{color:C.muted}}>{k}:</div>,
          <div key={`v${i}`} style={{color:C.white,fontWeight:700}}>{v}</div>
        ])}
      </div>
    </div>

    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr",gap:6}}>
      {[
        {l:"Total Work",  v:`${totalWorkH}h`, col:C.sky},
        {l:"Total Rest",  v:`${totalRestH}h`, col:C.green},
        {l:"Avg Rest/Day",v:`${(totalRestH/dim).toFixed(1)}h`,col:Number((totalRestH/dim).toFixed(1))>=10?C.green:C.coral},
      ].map(s=>(
        <div key={s.l} style={{background:C.ocean,borderRadius:9,padding:"9px",textAlign:"center"}}>
          <div style={{fontSize:19,fontWeight:800,color:s.col}}>{s.v}</div>
          <div style={{fontSize:10,color:C.muted}}>{s.l}</div>
        </div>
      ))}
    </div>

    <div style={{background:hasViol?"#1E0A0A":"#0A1E0A",borderRadius:9,padding:9,border:`1px solid ${hasViol?C.danger:C.green}`}}>
      <div style={{fontSize:12,fontWeight:800,color:hasViol?C.coral:C.green}}>
        {hasViol?`🚨 ${viols.length} MLC violation${viols.length>1?"s":""} detected`:"✅ MLC Compliant — no violations"}
      </div>
      {viols.slice(0,4).map((v,i)=><div key={i} style={{fontSize:11,color:C.muted,marginTop:3}}>• [{v.rule}] {v.detail}</div>)}
    </div>

    {/* Day-by-day table */}
    <div style={{background:C.ocean,borderRadius:11,overflow:"hidden"}}>
      <div style={{display:"grid",gridTemplateColumns:"32px 1fr 50px 50px",background:C.steel,padding:"6px 9px",fontSize:10,fontWeight:800,color:C.foam}}>
        <div>Day</div><div>Work Shifts</div><div style={{textAlign:"center"}}>Work</div><div style={{textAlign:"center"}}>Rest</div>
      </div>
      <div style={{maxHeight:260,overflowY:"auto"}}>
        {rows.map(row=>{
          const bad=row.restH<10&&row.workH>0;
          return(
            <div key={row.d} style={{display:"grid",gridTemplateColumns:"32px 1fr 50px 50px",padding:"5px 9px",borderBottom:`1px solid ${C.navy}`,background:bad?"rgba(192,57,43,0.10)":"transparent",fontSize:11,alignItems:"center"}}>
              <div style={{fontWeight:700,color:bad?C.coral:C.muted}}>{row.d}</div>
              <div style={{color:C.muted,fontSize:10,overflow:"hidden",whiteSpace:"nowrap",textOverflow:"ellipsis"}}>
                {row.shifts.length===0?"— rest day":row.shifts.map(s=>`${s.name||s.label} ${fracToHm(s.startH).slice(0,5)}–${fracToHm((s.startH+s.durationH)%24||24).slice(0,5)}`).join(", ")}
              </div>
              <div style={{textAlign:"center",color:C.sky,fontWeight:600}}>{row.workH>0?`${row.workH}h`:"—"}</div>
              <div style={{textAlign:"center",color:bad?C.coral:C.green,fontWeight:700}}>{row.restH}h{bad?" ⚠":""}</div>
            </div>
          );
        })}
      </div>
    </div>

    {/* Signature block */}
    <div style={{background:C.ocean,borderRadius:9,padding:"11px 13px",fontSize:11,color:C.muted}}>
      <div style={{fontWeight:700,color:C.foam,marginBottom:3}}>Certification (KS-0300 §4)</div>
      <div>I confirm the above records are accurate per MLC 2006 and STCW.</div>
      <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginTop:10}}>
        <div><div style={{borderBottom:`1px solid ${C.steel}`,marginBottom:2,height:18}}/><div>Master's Signature</div></div>
        <div><div style={{borderBottom:`1px solid ${C.steel}`,marginBottom:2,height:18}}/><div>Seafarer's Signature</div></div>
      </div>
    </div>
  </div>);
}

// ─── DepartmentsAdmin ─────────────────────────────────────────────────────────
function DepartmentsAdmin({departments,setDepartments,showToast}){
  const [editDeptId,  setEditDeptId]   = useState(null);
  const [showAddDept, setShowAddDept]  = useState(false);
  // Per-department state for adding a position
  const [addPosText,  setAddPosText]   = useState({});
  // New dept form
  const [newDeptName, setNewDeptName]  = useState("");
  const [newDeptIcon, setNewDeptIcon]  = useState("🏢");
  const [newDeptColor,setNewDeptColor] = useState("#3D8FBF");

  function addDept(){
    if(!newDeptName.trim()) return;
    setDepartments(ds=>[...ds,{id:`d${Date.now()}`,name:newDeptName.trim(),icon:newDeptIcon,color:newDeptColor,positions:[]}]);
    setNewDeptName(""); setNewDeptIcon("🏢"); setNewDeptColor("#3D8FBF"); setShowAddDept(false);
    showToast("Department created ✓");
  }
  function deleteDept(id){ setDepartments(ds=>ds.filter(d=>d.id!==id)); showToast("Department deleted"); }
  function addPosition(deptId){
    const txt=(addPosText[deptId]||"").trim(); if(!txt) return;
    setDepartments(ds=>ds.map(d=>d.id===deptId?{...d,positions:[...d.positions,txt]}:d));
    setAddPosText(p=>({...p,[deptId]:""})); showToast(`Position "${txt}" added ✓`);
  }
  function deletePosition(deptId,pos){
    setDepartments(ds=>ds.map(d=>d.id===deptId?{...d,positions:d.positions.filter(p=>p!==pos)}:d));
    showToast("Position removed");
  }
  function renameDept(id,name){ setDepartments(ds=>ds.map(d=>d.id===id?{...d,name}:d)); }
  function updateDeptColor(id,color){ setDepartments(ds=>ds.map(d=>d.id===id?{...d,color}:d)); }
  function updateDeptIcon(id,icon){ setDepartments(ds=>ds.map(d=>d.id===id?{...d,icon}:d)); }

  const ICON_OPTS=["🧭","⚙️","🍽️","📡","🦺","⚓","🔧","🛡️","🚢","📋","🏥","💡"];

  return(
    <div>
      <div style={S.adminHint}>
        Manage departments and the positions within each. These positions appear in crew profiles, filters, and the directory.
      </div>
      <button style={{...S.postBtn,margin:"10px 0",width:"100%"}} onClick={()=>setShowAddDept(v=>!v)}>
        {showAddDept?"✕ Cancel":"+ Add Department"}
      </button>

      {/* Add department form */}
      {showAddDept&&(
        <div style={{...S.deptCard,border:`1px solid ${C.sky}`,marginBottom:12}}>
          <div style={{fontSize:12,fontWeight:800,color:C.foam,marginBottom:10}}>New Department</div>
          <div style={{display:"flex",gap:8,marginBottom:8}}>
            <input style={{...S.inp,flex:1}} value={newDeptName} onChange={e=>setNewDeptName(e.target.value)} placeholder="Department name…"/>
          </div>
          <div style={{marginBottom:8}}>
            <div style={{fontSize:10,color:C.muted,marginBottom:5,fontWeight:700}}>ICON</div>
            <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>
              {ICON_OPTS.map(ic=><button key={ic} style={{...S.iconBtn,...(newDeptIcon===ic?S.iconBtnActive:{})}} onClick={()=>setNewDeptIcon(ic)}>{ic}</button>)}
            </div>
          </div>
          <div style={{marginBottom:10}}>
            <div style={{fontSize:10,color:C.muted,marginBottom:5,fontWeight:700}}>COLOR</div>
            <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>{COLOR_OPTS.map(o=><div key={o.v} style={{width:24,height:24,borderRadius:5,background:o.v,cursor:"pointer",border:newDeptColor===o.v?`3px solid ${C.foam}`:"3px solid transparent",boxSizing:"border-box"}} onClick={()=>setNewDeptColor(o.v)}/>)}</div>
          </div>
          <button style={{...S.saveBtn,opacity:newDeptName.trim()?1:.4}} onClick={addDept}>Create Department</button>
        </div>
      )}

      {/* Existing departments */}
      {departments.map(dept=>{
        const isEditing=editDeptId===dept.id;
        return(
          <div key={dept.id} style={{...S.deptCard,borderLeft:`4px solid ${dept.color}`}}>
            {/* Header */}
            <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:isEditing?10:0}}>
              <span style={{fontSize:20}}>{dept.icon}</span>
              <div style={{flex:1}}>
                <div style={{fontWeight:800,fontSize:14,color:C.foam}}>{dept.name}</div>
                <div style={{fontSize:10,color:C.muted}}>{dept.positions.length} position{dept.positions.length!==1?"s":""}</div>
              </div>
              <button style={S.editBtnSm} onClick={()=>setEditDeptId(isEditing?null:dept.id)}>{isEditing?"▲":"✏️"}</button>
              <button style={{...S.editBtnSm,color:C.coral}} onClick={()=>deleteDept(dept.id)}>🗑</button>
            </div>

            {/* Edit mode */}
            {isEditing&&(
              <div style={{display:"flex",flexDirection:"column",gap:10}}>
                {/* Rename */}
                <div>
                  <div style={{fontSize:10,color:C.muted,fontWeight:700,marginBottom:4}}>DEPARTMENT NAME</div>
                  <input style={S.inp} defaultValue={dept.name} onChange={e=>renameDept(dept.id,e.target.value)}/>
                </div>
                {/* Icon */}
                <div>
                  <div style={{fontSize:10,color:C.muted,fontWeight:700,marginBottom:4}}>ICON</div>
                  <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>{ICON_OPTS.map(ic=><button key={ic} style={{...S.iconBtn,...(dept.icon===ic?S.iconBtnActive:{})}} onClick={()=>updateDeptIcon(dept.id,ic)}>{ic}</button>)}</div>
                </div>
                {/* Color */}
                <div>
                  <div style={{fontSize:10,color:C.muted,fontWeight:700,marginBottom:4}}>COLOR</div>
                  <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>{COLOR_OPTS.map(o=><div key={o.v} style={{width:24,height:24,borderRadius:5,background:o.v,cursor:"pointer",border:dept.color===o.v?`3px solid ${C.foam}`:"3px solid transparent",boxSizing:"border-box"}} onClick={()=>updateDeptColor(dept.id,o.v)}/>)}</div>
                </div>
                {/* Positions list */}
                <div>
                  <div style={{fontSize:10,color:C.muted,fontWeight:700,marginBottom:6}}>POSITIONS</div>
                  {dept.positions.length===0&&<div style={{fontSize:11,color:C.muted,marginBottom:6}}>No positions yet.</div>}
                  <div style={{display:"flex",flexWrap:"wrap",gap:5,marginBottom:8}}>
                    {dept.positions.map(pos=>(
                      <div key={pos} style={{display:"flex",alignItems:"center",gap:4,background:C.navy,borderRadius:8,padding:"4px 8px",border:`1px solid ${C.steel}`}}>
                        <span style={{fontSize:12,color:C.white}}>{pos}</span>
                        <button style={{background:"none",border:"none",color:C.coral,cursor:"pointer",fontSize:11,padding:0,lineHeight:1}} onClick={()=>deletePosition(dept.id,pos)}>✕</button>
                      </div>
                    ))}
                  </div>
                  {/* Add position input */}
                  <div style={{display:"flex",gap:6}}>
                    <input style={{...S.inp,flex:1,fontSize:12}} placeholder="Add position…" value={addPosText[dept.id]||""} onChange={e=>setAddPosText(p=>({...p,[dept.id]:e.target.value}))} onKeyDown={e=>e.key==="Enter"&&addPosition(dept.id)}/>
                    <button style={{...S.postBtn,padding:"8px 14px",fontSize:12}} onClick={()=>addPosition(dept.id)}>+ Add</button>
                  </div>
                </div>
              </div>
            )}

            {/* Collapsed: show positions as chips */}
            {!isEditing&&dept.positions.length>0&&(
              <div style={{display:"flex",flexWrap:"wrap",gap:4,marginTop:8}}>
                {dept.positions.map(pos=>(
                  <span key={pos} style={{fontSize:10,color:C.muted,background:C.navy,borderRadius:6,padding:"2px 7px",border:`1px solid ${C.ocean}`}}>{pos}</span>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ─── VesselPickerForDrop ──────────────────────────────────────────────────────
// Shown when a template is dropped onto a flex/temporary worker with no home vessel
function VesselPickerForDrop({drop,vessels,crew,onConfirm,onCancel}){
  const [vesselId,setVesselId] = useState(vessels[0]?.id||"");
  const mem = crew.find(c=>c.id===drop.crewId);
  const tmpl = drop.tmpl;
  return(
    <div style={S.form}>
      {/* Crew + shift info */}
      <div style={{...S.adminHint,background:"#0D2030",border:`1px solid ${C.teal}`}}>
        <div style={{display:"flex",alignItems:"center",gap:10,marginBottom:8}}>
          <span style={{...S.avatar,background:mem?.color||C.sky,width:36,height:36,fontSize:13}}>{mem?.avatar}</span>
          <div>
            <div style={{fontWeight:700,color:C.foam,fontSize:14}}>{mem?.name}</div>
            <div style={{fontSize:11,color:C.muted}}>{mem?.role} · No fixed vessel</div>
          </div>
        </div>
        <div style={{display:"flex",alignItems:"center",gap:8,padding:"8px 10px",background:"rgba(0,0,0,.2)",borderRadius:8}}>
          <div style={{width:10,height:10,borderRadius:3,background:tmpl.color,flexShrink:0}}/>
          <div>
            <div style={{fontSize:12,fontWeight:700,color:C.white}}>{tmpl.name}</div>
            <div style={{fontSize:10,color:C.muted}}>{fracToHm(tmpl.startH)} – {fracToHm((tmpl.startH+tmpl.durationH)%24||24)} · {fmtDur(tmpl.durationH)} · {fmtKey(drop.key)}</div>
          </div>
        </div>
      </div>

      <div style={{fontSize:13,color:C.white,lineHeight:1.6}}>
        <strong style={{color:C.foam}}>{mem?.name}</strong> has no fixed home vessel.
        Please select which vessel they will be mustered on for this shift:
      </div>

      <label style={S.lbl}>Vessel for this shift</label>
      <div style={{display:"flex",flexDirection:"column",gap:6}}>
        {vessels.map(v=>(
          <div key={v.id}
            style={{
              display:"flex",alignItems:"center",gap:12,
              padding:"11px 14px",borderRadius:10,cursor:"pointer",
              background:vesselId===v.id?C.steel:C.ocean,
              border:`2px solid ${vesselId===v.id?C.sky:C.ocean}`,
              transition:"all .15s",
            }}
            onClick={()=>setVesselId(v.id)}>
            <div style={{fontSize:20}}>🚢</div>
            <div style={{flex:1}}>
              <div style={{fontSize:13,fontWeight:700,color:vesselId===v.id?C.foam:C.white}}>{v.name}</div>
              <div style={{fontSize:10,color:C.muted}}>{v.type} · {v.flag} · {v.imo}</div>
            </div>
            {vesselId===v.id&&<div style={{color:C.sky,fontWeight:800,fontSize:16}}>✓</div>}
          </div>
        ))}
      </div>

      <div style={{display:"flex",gap:8,marginTop:4}}>
        <button style={{...S.saveBtn,flex:1}} onClick={()=>onConfirm(vesselId)}>
          Assign to {vessels.find(v=>v.id===vesselId)?.name||"vessel"}
        </button>
        <button style={{...S.saveBtn,background:C.steel,color:C.muted,flexShrink:0,fontSize:13}} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

// ─── ForumCategoriesAdmin ─────────────────────────────────────────────────────
function ForumCategoriesAdmin({forumChannels,setForumChannels,forumChannel,setForumChannel,showToast}){
  const [editId,    setEditId]    = useState(null);
  const [showAdd,   setShowAdd]   = useState(false);
  const [newLabel,  setNewLabel]  = useState("");
  const [newIcon,   setNewIcon]   = useState("💬");
  const [editLabel, setEditLabel] = useState("");
  const [editIcon,  setEditIcon]  = useState("");

  const ICON_OPTS=["💬","📢","⚙️","🧭","🍽️","⚓","🔧","🛡️","🚢","📋","🏥","💡","🎯","📌","🗒️","🌊"];

  function addChannel(){
    if(!newLabel.trim()) return;
    const id="ch"+Date.now();
    setForumChannels(cs=>[...cs,{id,label:newLabel.trim(),icon:newIcon}]);
    setNewLabel(""); setNewIcon("💬"); setShowAdd(false);
    showToast(`Channel "${newLabel.trim()}" created ✓`);
  }
  function startEdit(ch){
    setEditId(ch.id); setEditLabel(ch.label); setEditIcon(ch.icon);
  }
  function saveEdit(id){
    if(!editLabel.trim()) return;
    setForumChannels(cs=>cs.map(c=>c.id===id?{...c,label:editLabel.trim(),icon:editIcon}:c));
    setEditId(null); showToast("Channel updated ✓");
  }
  function deleteChannel(id){
    if(forumChannel===id) setForumChannel(forumChannels.find(c=>c.id!==id)?.id||"general");
    setForumChannels(cs=>cs.filter(c=>c.id!==id));
    showToast("Channel deleted");
  }

  return(
    <div style={{display:"flex",flexDirection:"column",gap:10}}>
      <div style={S.adminHint}>
        Manage forum channels/categories. Crew members see these as tabs in the Forum. Changes apply immediately.
      </div>
      <button style={{...S.postBtn,width:"100%"}} onClick={()=>setShowAdd(v=>!v)}>
        {showAdd?"✕ Cancel":"+ Add Channel"}
      </button>

      {showAdd&&(
        <div style={{...S.deptCard,border:`1px solid ${C.sky}`}}>
          <div style={{fontSize:12,fontWeight:800,color:C.foam,marginBottom:10}}>New Channel</div>
          <label style={S.lbl}>Channel Name</label>
          <input style={S.inp} value={newLabel} onChange={e=>setNewLabel(e.target.value)} placeholder="e.g. Safety, Deck Operations…"/>
          <label style={{...S.lbl,marginTop:8}}>Icon</label>
          <div style={{display:"flex",gap:5,flexWrap:"wrap",marginTop:4}}>
            {ICON_OPTS.map(ic=><button key={ic} style={{...S.iconBtn,...(newIcon===ic?S.iconBtnActive:{})}} onClick={()=>setNewIcon(ic)}>{ic}</button>)}
          </div>
          <div style={{marginTop:10,background:C.navy,borderRadius:8,padding:"8px 12px",fontSize:13}}>
            Preview: <strong style={{color:C.foam}}>{newIcon} {newLabel||"Channel name"}</strong>
          </div>
          <button style={{...S.saveBtn,marginTop:10,opacity:newLabel.trim()?1:.4}} onClick={addChannel}>Create Channel</button>
        </div>
      )}

      {forumChannels.map(ch=>(
        <div key={ch.id} style={S.deptCard}>
          {editId===ch.id?(
            <div style={{display:"flex",flexDirection:"column",gap:8}}>
              <label style={S.lbl}>Channel Name</label>
              <input style={S.inp} value={editLabel} onChange={e=>setEditLabel(e.target.value)}/>
              <label style={S.lbl}>Icon</label>
              <div style={{display:"flex",gap:5,flexWrap:"wrap"}}>
                {ICON_OPTS.map(ic=><button key={ic} style={{...S.iconBtn,...(editIcon===ic?S.iconBtnActive:{})}} onClick={()=>setEditIcon(ic)}>{ic}</button>)}
              </div>
              <div style={{display:"flex",gap:7,marginTop:4}}>
                <button style={{...S.saveBtn,flex:1,fontSize:13}} onClick={()=>saveEdit(ch.id)}>Save</button>
                <button style={{...S.infoBtn,fontSize:13,padding:"10px 14px"}} onClick={()=>setEditId(null)}>Cancel</button>
              </div>
            </div>
          ):(
            <div style={{display:"flex",alignItems:"center",gap:10}}>
              <span style={{fontSize:22}}>{ch.icon}</span>
              <div style={{flex:1}}>
                <div style={{fontWeight:700,fontSize:14,color:C.foam}}>{ch.label}</div>
                <div style={{fontSize:10,color:C.muted}}>ID: {ch.id}</div>
              </div>
              <button style={S.editBtnSm} onClick={()=>startEdit(ch)}>✏️</button>
              <button style={{...S.editBtnSm,color:C.coral}} onClick={()=>deleteChannel(ch.id)}>🗑</button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ─── PermissionsAdmin ─────────────────────────────────────────────────────────
function PermissionsAdmin({policies,setPolicies}){
  function toggle(level,capId){
    setPolicies(p=>({...p,[level]:{...p[level],[capId]:!p[level][capId]}}));
  }
  function reset(level){
    setPolicies(p=>({...p,[level]:{...DEFAULT_POLICIES[level]}}));
  }

  // Group capabilities
  const groups=[...new Set(CAPABILITY_DEFS.map(c=>c.group))];

  return(
    <div style={{display:"flex",flexDirection:"column",gap:16}}>
      <div style={S.adminHint}>
        Define what <strong style={{color:C.foam}}>Read</strong> and <strong style={{color:C.foam}}>Write</strong> users are allowed to do.
        Admin users always have full access to everything. Changes apply immediately.
      </div>

      {/* Admin summary */}
      <div style={{background:"#0D2A10",borderRadius:12,padding:"12px 14px",border:`1px solid ${C.green}`}}>
        <div style={{fontWeight:800,color:C.green,fontSize:13,marginBottom:4}}>🛡️ Admin — Full Access</div>
        <div style={{fontSize:11,color:C.muted}}>Admins always have all capabilities enabled and cannot be restricted.</div>
      </div>

      {/* Read and Write columns */}
      {["read","write"].map(level=>(
        <div key={level} style={{background:C.ocean,borderRadius:12,padding:"14px",border:`1px solid ${C.steel}`}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:12}}>
            <div>
              <div style={{fontWeight:800,fontSize:14,color:C.foam}}>
                {level==="read"?"👁 Read Access":"✏️ Write Access"}
              </div>
              <div style={{fontSize:10,color:C.muted,marginTop:2}}>
                {level==="read"?"View-only users — limited interaction":"Standard crew — can interact with shifts"}
              </div>
            </div>
            <button style={{...S.infoBtn,fontSize:10,padding:"4px 9px"}} onClick={()=>reset(level)}>Reset defaults</button>
          </div>

          {groups.map(group=>{
            const caps=CAPABILITY_DEFS.filter(c=>c.group===group);
            return(
              <div key={group} style={{marginBottom:12}}>
                <div style={{fontSize:10,fontWeight:800,color:C.muted,letterSpacing:.8,marginBottom:6}}>{group.toUpperCase()}</div>
                {caps.map(cap=>{
                  const on=policies[level]?.[cap.id]===true;
                  return(
                    <div key={cap.id} style={{display:"flex",alignItems:"flex-start",gap:10,marginBottom:8,padding:"8px 10px",background:C.navy,borderRadius:9,cursor:"pointer"}} onClick={()=>toggle(level,cap.id)}>
                      {/* Toggle */}
                      <div style={{...S.toggleTrack,marginTop:2,flexShrink:0,...(on?S.toggleTrackOn:{})}}>
                        <div style={{...S.toggleThumb,...(on?S.toggleThumbOn:{})}}/>
                      </div>
                      <div style={{flex:1}}>
                        <div style={{fontSize:12,fontWeight:700,color:on?C.white:C.muted}}>{cap.label}</div>
                        <div style={{fontSize:10,color:C.muted,marginTop:2,lineHeight:1.4}}>{cap.desc}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

// ─── ShiftRequestForm ──────────────────────────────────────────────────────────
function ShiftRequestForm({shift,shiftKey,crew,vessels,shifts,onSubmit,canSwap,canRelief}){
  const [type,       setType]      = useState(canSwap?"swap":canRelief?"relief":"giveaway");
  const [targetId,   setTargetId]  = useState("");
  const [myShiftSel, setMyShiftSel]= useState(shiftKey+"||"+shift.id); // "key||id" of MY shift
  const [theirShiftSel,setTheirShiftSel]= useState(""); // "key||id" of THEIR shift (swap)
  const [note,       setNote]      = useState("");
  const vessel = vessels.find(v=>v.id===shift.vesselId);
  const otherCrew = crew.filter(c=>c.id!==shift.crewId);
  const targetMem = crew.find(c=>c.id===Number(targetId));

  // All my shifts (requester's shifts)
  const myShifts = [];
  Object.entries(shifts).forEach(([key,ds])=>ds.forEach(s=>{ if(s.crewId===shift.crewId&&!s.isRest) myShifts.push({...s,key,label2:`${fmtKey(key)} · ${s.label||s.name} (${fracToHm(s.startH)}–${fracToHm((s.startH+s.durationH)%24||24)})`}); }));

  // Their shifts (target crew)
  const theirShifts = [];
  if(targetId) Object.entries(shifts).forEach(([key,ds])=>ds.forEach(s=>{ if(s.crewId===Number(targetId)&&!s.isRest) theirShifts.push({...s,key,label2:`${fmtKey(key)} · ${s.label||s.name} (${fracToHm(s.startH)}–${fracToHm((s.startH+s.durationH)%24||24)})`}); }));

  const typeOpts=[
    canSwap   &&{id:"swap",    icon:"↔️",label:"Shift Swap",   desc:"Exchange one of your shifts with one of another crew member's shifts."},
    canRelief &&{id:"relief",  icon:"🔄",label:"Shift Relief", desc:"Ask another crew member to cover this shift for you."},
              {id:"giveaway",  icon:"🎁",label:"Give Away",    desc:"Give this shift away — admin will find a replacement."},
  ].filter(Boolean);

  function buildShiftB(){
    if(!theirShiftSel) return null;
    const [key,id]=theirShiftSel.split("||");
    const s=(shifts[key]||[]).find(x=>x.id===id);
    if(!s) return null;
    return {key,label:s.label||s.name,startH:s.startH,durationH:s.durationH};
  }
  function buildShiftA(){
    const [key,id]=myShiftSel.split("||");
    const s=(shifts[key]||[]).find(x=>x.id===id);
    if(!s) return {key,label:shift.label||shift.name,startH:shift.startH,durationH:shift.durationH};
    return {key,label:s.label||s.name,startH:s.startH,durationH:s.durationH};
  }

  return(<div style={S.form}>
    {/* My shift being offered */}
    <div style={{background:C.ocean,borderRadius:10,padding:"10px 12px",borderLeft:`4px solid ${shift.color}`}}>
      <div style={{fontSize:10,color:C.muted,fontWeight:700,marginBottom:4}}>YOUR SHIFT</div>
      <div style={{fontWeight:700,color:C.foam,fontSize:13}}>{shift.label||shift.name}</div>
      <div style={{fontSize:11,color:C.muted,marginTop:2}}>{fmtKey(shiftKey)} · {fracToHm(shift.startH)}–{fracToHm((shift.startH+shift.durationH)%24||24)} · {fmtDur(shift.durationH)}</div>
      {vessel&&<div style={{fontSize:11,color:C.sky,marginTop:2}}>🚢 {vessel.name}</div>}
    </div>

    {/* Request type */}
    <label style={S.lbl}>Request Type</label>
    <div style={{display:"flex",flexDirection:"column",gap:5}}>
      {typeOpts.map(t=>(
        <div key={t.id} style={{padding:"9px 12px",borderRadius:9,cursor:"pointer",background:type===t.id?C.steel:C.ocean,border:`2px solid ${type===t.id?C.sky:C.ocean}`,transition:"all .15s"}} onClick={()=>setType(t.id)}>
          <div style={{fontWeight:700,fontSize:13,color:type===t.id?C.foam:C.white}}>{t.icon} {t.label}</div>
          <div style={{fontSize:10,color:C.muted,marginTop:2}}>{t.desc}</div>
        </div>
      ))}
    </div>

    {/* Which of MY shifts to offer (for swap) */}
    {type==="swap"&&myShifts.length>1&&(
      <>
        <label style={S.lbl}>Which of your shifts to offer in exchange</label>
        <select style={S.inp} value={myShiftSel} onChange={e=>setMyShiftSel(e.target.value)}>
          {myShifts.map(s=><option key={s.key+"||"+s.id} value={s.key+"||"+s.id}>{s.label2}</option>)}
        </select>
      </>
    )}

    {/* Target crew member */}
    {(type==="swap"||type==="relief")&&(
      <>
        <label style={S.lbl}>{type==="swap"?"Swap with (choose crew member)":"Who should cover this shift"}</label>
        <select style={S.inp} value={targetId} onChange={e=>{setTargetId(e.target.value);setTheirShiftSel("");}}>
          <option value="">— Any available crew member —</option>
          {otherCrew.map(c=><option key={c.id} value={c.id}>{c.name} · {c.role}</option>)}
        </select>
      </>
    )}

    {/* Their shift to receive (for swap) */}
    {type==="swap"&&targetId&&theirShifts.length>0&&(
      <>
        <label style={S.lbl}>Which of {targetMem?.name}'s shifts to receive</label>
        <select style={S.inp} value={theirShiftSel} onChange={e=>setTheirShiftSel(e.target.value)}>
          <option value="">— Select a shift —</option>
          {theirShifts.map(s=><option key={s.key+"||"+s.id} value={s.key+"||"+s.id}>{s.label2}</option>)}
        </select>
        {theirShiftSel&&(
          <div style={{background:C.ocean,borderRadius:9,padding:"9px 12px",fontSize:11,color:C.muted}}>
            ↔️ You give: <strong style={{color:C.foam}}>{buildShiftA().label} on {fmtKey(buildShiftA().key)}</strong><br/>
            ↔️ You get: <strong style={{color:C.foam}}>{buildShiftB()?.label} on {fmtKey(buildShiftB()?.key)}</strong>
          </div>
        )}
      </>
    )}
    {type==="swap"&&targetId&&theirShifts.length===0&&(
      <div style={{...S.adminHint,border:`1px solid ${C.amber}`,color:C.amber}}>⚠ {targetMem?.name} has no scheduled shifts to swap with.</div>
    )}

    <label style={S.lbl}>Reason / Note</label>
    <input style={S.inp} value={note} onChange={e=>setNote(e.target.value)} placeholder="e.g. Medical appointment, family event…"/>
    <div style={S.adminHint}>This request goes to admin for approval. You will be notified of the outcome.</div>
    <button style={S.saveBtn} onClick={()=>onSubmit({
      type,
      shift:({...shift,...(()=>{const [key,id]=myShiftSel.split("||");return{shiftKey:key,shiftId:id};})()}),
      shiftKey:myShiftSel.split("||")[0],
      shiftB:type==="swap"?buildShiftB():null,
      targetCrewId:targetId?Number(targetId):null,
      note,
    })}>Submit Request</button>
  </div>);
}

// ─── Modal ─────────────────────────────────────────────────────────────────────
function Modal({title,onClose,children}){return(<div style={S.overlay} onClick={onClose}><div style={S.modal} onClick={e=>e.stopPropagation()}><div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:15}}><div style={{fontSize:16,fontWeight:800,color:C.foam}}>{title}</div><button style={{background:"none",border:"none",color:C.muted,fontSize:22,cursor:"pointer"}} onClick={onClose}>✕</button></div>{children}</div></div>);}

// ─── Styles ────────────────────────────────────────────────────────────────────
const S={
  app:{fontFamily:"'Barlow','Segoe UI',sans-serif",background:C.navy,minHeight:"100vh",maxWidth:540,margin:"0 auto",display:"flex",flexDirection:"column",color:C.white,position:"relative"},
  header:{background:`linear-gradient(135deg,${C.navy} 0%,${C.ocean} 100%)`,borderBottom:`1px solid ${C.ocean}`,padding:"13px 16px 0",flexShrink:0},
  hRow:{display:"flex",alignItems:"center",justifyContent:"space-between",paddingBottom:11},
  logo:{display:"flex",alignItems:"center",gap:10},
  logoText:{fontSize:19,fontWeight:700,letterSpacing:1,color:C.foam},
  logoSub:{fontSize:10,color:C.muted},
  invBtn:{background:C.coral,color:C.white,border:"none",borderRadius:18,padding:"6px 13px",fontWeight:700,fontSize:12,cursor:"pointer"},
  approvalBtn:{background:"#4A3200",color:C.amber,border:`1px solid ${C.amber}`,borderRadius:18,padding:"6px 10px",fontSize:12,fontWeight:700,cursor:"pointer"},
  mlcBanner:{display:"flex",alignItems:"center",gap:8,padding:"7px 13px",marginLeft:-16,marginRight:-16,fontSize:12,fontWeight:600,cursor:"pointer",color:"#FFD0C0",borderTop:`1px solid rgba(255,255,255,0.1)`},
  main:{flex:1,overflowY:"auto",paddingBottom:80,display:"flex",flexDirection:"column"},
  section:{padding:"13px 13px 0"},

  // Roster
  rosterControls:{padding:"10px 12px 0",flexShrink:0},
  palette:{background:C.dark,borderBottom:`1px solid ${C.ocean}`,padding:"7px 12px",flexShrink:0},
  paletteLabel:{fontSize:9,color:C.muted,marginBottom:5,fontWeight:600,letterSpacing:.4},
  paletteRow:{display:"flex",gap:5,overflowX:"auto",paddingBottom:3,alignItems:"center"},
  templateChip:{borderRadius:7,padding:"5px 8px",fontSize:10,fontWeight:700,color:"#fff",cursor:"grab",whiteSpace:"nowrap",userSelect:"none",boxShadow:"0 2px 6px rgba(0,0,0,.3)",flexShrink:0},
  trashBin:{display:"flex",alignItems:"center",justifyContent:"center",width:36,height:30,borderRadius:8,border:"2px dashed #555",fontSize:18,cursor:"default",transition:"all .15s",flexShrink:0,marginLeft:4},
  trashBinActive:{border:`2px dashed ${C.danger}`,background:"rgba(192,57,43,0.25)",transform:"scale(1.1)"},
  rosterWrap:{flex:1,display:"flex",flexDirection:"column",overflow:"hidden"},
  rosterHeader:{display:"flex",borderBottom:`1px solid ${C.steel}`,background:C.dark,flexShrink:0},
  crewColHdr:{width:68,flexShrink:0,borderRight:`1px solid ${C.steel}`},
  rosterDayHdr:{flex:1,textAlign:"center",padding:"5px 2px",borderRight:`1px solid ${C.steel}`,minWidth:0},
  rosterRow:{display:"flex",borderBottom:`1px solid ${C.ocean}`,minHeight:62},
  crewCell:{width:68,flexShrink:0,borderRight:`1px solid ${C.steel}`,padding:"5px 4px",display:"flex",flexDirection:"column",alignItems:"center",gap:3,background:C.dark},
  crewCellName:{fontSize:10,fontWeight:700,color:C.foam,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",width:"100%",textAlign:"center"},
  rosterCell:{flex:1,borderRight:`1px solid ${C.ocean}`,padding:"2px 2px",minWidth:0,position:"relative",transition:"background .12s"},
  rosterCellDrop:{background:"rgba(61,143,191,0.22)",outline:`2px dashed ${C.sky}`},
  dropHint:{position:"absolute",inset:0,display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,color:C.sky,opacity:.4,pointerEvents:"none"},

  // Shift block
  shiftBlock:{borderRadius:5,padding:"3px 4px",marginBottom:2,userSelect:"none",boxShadow:"0 1px 4px rgba(0,0,0,.3)",overflow:"hidden"},
  shiftPopover:{position:"absolute",top:"100%",left:0,zIndex:100,background:C.navy,borderRadius:10,padding:"10px 12px",border:`1px solid ${C.sky}`,minWidth:170,boxShadow:"0 4px 20px rgba(0,0,0,.6)"},
  popBtn:{display:"block",width:"100%",textAlign:"left",background:C.ocean,color:C.white,border:"none",borderRadius:6,padding:"6px 9px",fontSize:11,cursor:"pointer",fontWeight:600,marginBottom:4},

  // Month grid
  grid:{display:"grid",gridTemplateColumns:"repeat(7,1fr)",gap:2},
  dHdr:{textAlign:"center",fontSize:9,color:C.muted,fontWeight:700,padding:"3px 0"},
  cell:{background:C.ocean,borderRadius:7,minHeight:38,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",cursor:"pointer",border:"2px solid transparent",padding:"2px 0"},
  emptyCell:{background:"transparent",cursor:"default"},
  todayCell:{border:`2px solid ${C.foam}`},
  selCell:{background:C.steel,border:`2px solid ${C.sky}`},
  violCell:{background:"#2A1010",border:`2px solid ${C.danger}`},
  dayNum:{fontSize:12,color:C.white,fontWeight:500},
  todayNum:{fontSize:12,color:C.foam,fontWeight:800},
  dots:{display:"flex",gap:2,marginTop:1},
  dot:{width:5,height:5,borderRadius:"50%"},

  viewToggle:{display:"flex",background:C.ocean,borderRadius:9,padding:2,gap:2},
  viewBtn:{flex:1,background:"none",border:"none",color:C.muted,borderRadius:7,padding:"6px 14px",fontSize:11,fontWeight:600,cursor:"pointer"},
  viewBtnActive:{background:C.steel,color:C.foam},
  mNav2:{display:"flex",alignItems:"center",gap:8},
  navBtn2:{background:C.ocean,color:C.foam,border:"none",borderRadius:7,width:30,height:30,fontSize:16,cursor:"pointer"},
  periodTitle:{fontSize:13,fontWeight:700,color:C.foam},
  filterSel:{flex:1,background:C.ocean,border:`1px solid ${C.steel}`,borderRadius:8,color:C.white,padding:"7px 8px",fontSize:12,outline:"none"},

  avatar:{display:"flex",alignItems:"center",justifyContent:"center",width:34,height:34,borderRadius:"50%",fontSize:13,fontWeight:800,color:C.white,flexShrink:0},
  shiftName:{fontSize:13,fontWeight:700},
  shiftMeta:{fontSize:10,color:C.muted,marginTop:1},
  editBtnSm:{background:"none",border:"none",color:C.muted,fontSize:15,cursor:"pointer",padding:"3px 7px"},
  secHdr:{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:11},
  secTitle:{fontSize:16,fontWeight:700,color:C.foam},
  empty:{color:C.muted,fontSize:13,textAlign:"center",padding:"16px 0"},
  infoBtn:{background:C.ocean,color:C.muted,border:`1px solid ${C.steel}`,borderRadius:9,padding:"5px 10px",fontSize:11,cursor:"pointer"},
  postBtn:{background:C.green,color:C.white,border:"none",borderRadius:12,padding:"6px 14px",fontSize:12,fontWeight:700,cursor:"pointer"},
  mlcSummRow:{display:"flex",gap:6,marginBottom:11},
  mlcSumCard:{flex:1,background:C.ocean,borderRadius:11,padding:"9px",textAlign:"center",border:"2px solid"},
  mlcSumLbl:{fontSize:10,color:C.muted,marginTop:2},
  mlcCrewCard:{display:"flex",alignItems:"center",background:C.ocean,borderRadius:11,padding:"10px",marginBottom:6,gap:8},
  violExpand:{background:"#1A0808",borderRadius:11,padding:11,marginBottom:6,border:`1px solid ${C.danger}`},
  violExpandHdr:{fontSize:13,fontWeight:800,color:C.coral,marginBottom:7},
  violRow:{display:"flex",gap:7,alignItems:"flex-start",padding:"6px 9px",background:"rgba(255,255,255,0.04)",borderRadius:7},
  violRuleBadge:(sev)=>({flexShrink:0,background:sev==="danger"?C.danger:C.warn,color:"#fff",borderRadius:5,padding:"2px 5px",fontSize:10,fontWeight:800}),
  violDetail:{fontSize:11,color:C.muted,marginTop:1},
  ruleCard:{background:C.ocean,borderRadius:11,padding:"11px 13px",marginTop:7,marginBottom:13},
  ruleCardHdr:{fontSize:11,fontWeight:800,color:C.foam,marginBottom:7},
  ruleRow:{display:"flex",alignItems:"flex-start",gap:8,marginBottom:6},
  ruleBadge:{flexShrink:0,color:"#fff",borderRadius:5,padding:"2px 5px",fontSize:10,fontWeight:800},
  ruleTxt:{fontSize:11,color:C.muted,lineHeight:1.5},
  dangBadge:{background:"#4A1010",color:C.coral,borderRadius:6,padding:"2px 6px",fontSize:11,fontWeight:700},
  warnBadge:{background:"#4A3200",color:C.amber,borderRadius:6,padding:"2px 6px",fontSize:11,fontWeight:700},
  okBadge:{background:"#0D3020",color:C.green,borderRadius:6,padding:"2px 6px",fontSize:11,fontWeight:700},
  subTabs:{display:"flex",gap:4,marginBottom:12,background:C.ocean,borderRadius:9,padding:3},
  subTab:{flex:1,background:"none",border:"none",color:C.muted,borderRadius:7,padding:"7px 4px",fontSize:10,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap",minWidth:0},
  subTabActive:{background:C.steel,color:C.foam},
  adminTabGrid:{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:16},
  adminTabCard:{background:C.ocean,border:`2px solid ${C.steel}`,borderRadius:12,padding:"12px 12px",cursor:"pointer",textAlign:"left",transition:"all .15s"},
  adminTabCardActive:{background:C.steel,border:`2px solid ${C.sky}`},
  inlineBadge:{borderRadius:8,padding:"1px 5px",fontSize:9,fontWeight:800,color:"#000",marginLeft:3},
  adminHint:{fontSize:11,color:C.muted,background:C.ocean,borderRadius:8,padding:"8px 10px",lineHeight:1.55},
  templateCard:{display:"flex",background:C.ocean,borderRadius:10,marginBottom:7,overflow:"hidden",alignItems:"center"},
  vesselCard:{background:C.ocean,borderRadius:12,padding:12,marginBottom:9,border:`1px solid ${C.steel}`},
  vesselHdr:{display:"flex",justifyContent:"space-between",alignItems:"flex-start"},
  approvalCard:{background:C.navy,borderRadius:11,padding:11,marginBottom:7},
  approvalHdr:{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:5},
  statusBadge:{borderRadius:7,padding:"2px 7px",fontSize:10,fontWeight:700},
  acceptBtn:{background:C.green,color:"#fff",border:"none",borderRadius:7,padding:"6px 10px",fontSize:12,fontWeight:700,cursor:"pointer"},
  adminCrewCard:{display:"flex",alignItems:"center",background:C.navy,borderRadius:9,padding:"10px",marginBottom:6,gap:8},
  permSel:{background:C.ocean,border:`1px solid ${C.steel}`,borderRadius:7,color:C.white,padding:"4px 7px",fontSize:11,outline:"none"},
  removeUserBtn:{background:"none",border:`1px solid ${C.danger}`,color:C.coral,borderRadius:6,padding:"3px 7px",fontSize:10,cursor:"pointer"},
  composer:{display:"flex",gap:9,background:C.ocean,borderRadius:11,padding:"10px 11px",marginBottom:11,alignItems:"flex-start"},
  composerInput:{background:C.navy,border:`1px solid ${C.steel}`,borderRadius:8,color:C.white,padding:"8px 10px",fontSize:13,outline:"none",width:"100%",boxSizing:"border-box",resize:"none",fontFamily:"inherit"},
  forumCard:{background:C.ocean,borderRadius:12,padding:11,marginBottom:9,border:`1px solid ${C.steel}`},
  pinnedBadge:{fontSize:10,color:C.amber,fontWeight:700,marginBottom:5},
  forumPostHdr:{display:"flex",alignItems:"flex-start",gap:8,marginBottom:8},
  forumText:{fontSize:13,lineHeight:1.6,marginBottom:7},
  repliesWrap:{borderTop:`1px solid ${C.navy}`,paddingTop:7,marginBottom:5},
  repliesToggle:{background:"none",border:"none",color:C.muted,fontSize:12,cursor:"pointer",padding:"2px 0"},
  replyCard:{display:"flex",gap:7,marginTop:8,alignItems:"flex-start"},
  replyBtn:{background:"none",border:`1px solid ${C.steel}`,color:C.muted,borderRadius:7,padding:"4px 11px",fontSize:11,cursor:"pointer"},
  forumActionBtn:{background:"none",border:"none",color:C.muted,fontSize:14,cursor:"pointer",padding:"2px 4px"},
  filterRow:{display:"flex",gap:5,overflowX:"auto",paddingBottom:7,marginBottom:8},
  chip:{background:C.ocean,color:C.muted,border:"none",borderRadius:13,padding:"5px 10px",fontSize:11,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap"},
  chipActive:{background:C.sky,color:C.white},
  notifCard:{display:"flex",alignItems:"flex-start",background:C.ocean,borderRadius:11,padding:"10px 12px",marginBottom:6,gap:8},
  notifRead:{opacity:.5},
  unreadDot:{width:7,height:7,borderRadius:"50%",background:C.coral,flexShrink:0,marginTop:4},
  markReadBtn:{background:"none",border:`1px solid ${C.muted}`,color:C.muted,borderRadius:10,padding:"4px 9px",fontSize:11,cursor:"pointer"},
  // Toggle switch
  toggleTrack:{width:42,height:24,borderRadius:12,background:"#333",display:"flex",alignItems:"center",padding:"2px",transition:"background .2s",flexShrink:0},
  toggleTrackOn:{background:C.sky},
  toggleThumb:{width:20,height:20,borderRadius:"50%",background:"#aaa",transition:"all .2s"},
  toggleThumbOn:{background:"#fff",transform:"translateX(18px)"},
  bnav:{position:"fixed",bottom:0,left:"50%",transform:"translateX(-50%)",width:"100%",maxWidth:540,background:C.navy,borderTop:`1px solid ${C.ocean}`,display:"flex",zIndex:100},
  bnavItem:{flex:1,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",background:"none",border:"none",color:C.muted,padding:"6px 0 10px",cursor:"pointer",position:"relative",gap:1},
  bnavActive:{color:C.foam},
  badge:{position:"absolute",top:3,right:"calc(50% - 15px)",color:"#fff",borderRadius:9,padding:"1px 4px",fontSize:8,fontWeight:800},
  overlay:{position:"fixed",inset:0,background:"rgba(0,0,0,0.72)",display:"flex",alignItems:"flex-end",justifyContent:"center",zIndex:200},
  modal:{background:C.navy,borderRadius:"17px 17px 0 0",width:"100%",maxWidth:540,padding:"17px 17px 36px",maxHeight:"90vh",overflowY:"auto"},
  form:{display:"flex",flexDirection:"column",gap:9},
  lbl:{fontSize:11,fontWeight:700,color:C.muted,letterSpacing:.5},
  inp:{background:C.ocean,border:`1px solid ${C.steel}`,borderRadius:9,color:C.white,padding:"8px 10px",fontSize:13,outline:"none",width:"100%",boxSizing:"border-box"},
  presetInfo:{background:C.ocean,borderRadius:9,padding:"8px 11px",fontSize:12,color:C.muted},
  saveBtn:{background:C.coral,color:C.white,border:"none",borderRadius:10,padding:12,fontSize:14,fontWeight:800,cursor:"pointer",marginTop:3},
  crewChip:{background:C.ocean,color:C.muted,border:`1px solid ${C.steel}`,borderRadius:10,padding:"3px 9px",fontSize:10,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap"},
  crewChipActive:{background:C.sky,color:C.white,border:`1px solid ${C.sky}`},
  dirCard:{background:C.ocean,borderRadius:12,padding:"13px 14px",marginBottom:9,border:`1px solid ${C.steel}`,cursor:"pointer",transition:"border .15s"},
  dirActionBtn:{display:"inline-flex",alignItems:"center",justifyContent:"center",gap:5,borderRadius:8,padding:"7px 14px",fontSize:12,fontWeight:700,color:"#fff",cursor:"pointer"},
  deptCard:{background:C.ocean,borderRadius:12,padding:"13px 14px",marginBottom:9,border:`1px solid ${C.steel}`},
  iconBtn:{background:C.navy,border:`1px solid ${C.steel}`,borderRadius:6,padding:"4px 6px",fontSize:16,cursor:"pointer",lineHeight:1},
  iconBtnActive:{background:C.steel,border:`1px solid ${C.sky}`},
  toast:{position:"fixed",bottom:88,left:"50%",transform:"translateX(-50%)",color:"#fff",borderRadius:10,padding:"10px 20px",fontWeight:700,fontSize:13,zIndex:300,whiteSpace:"nowrap",boxShadow:"0 4px 20px rgba(0,0,0,.45)"},
};
