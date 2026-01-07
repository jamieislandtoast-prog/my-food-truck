import React, { useState, useEffect, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged, signInWithCustomToken } from 'firebase/auth';
import { getFirestore, collection, doc, onSnapshot, setDoc, deleteDoc, addDoc, serverTimestamp } from 'firebase/firestore';
import { ChevronLeft, ChevronRight, Plus, Trash2, X, Image as ImageIcon, Edit2, Camera, FileText, Upload, MessageCircle, MapPin, ExternalLink, Lock, Settings } from 'lucide-react';

// --- Firebase 配置 ---
const firebaseConfig = JSON.parse(__firebase_config);
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const appId = typeof __app_id !== 'undefined' ? __app_id : 'food-truck-calendar';

export default function App() {
  const [user, setUser] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false); // 是否為管理員模式
  const [currentDate, setCurrentDate] = useState(new Date());
  const [events, setEvents] = useState({});
  const [photos, setPhotos] = useState([]);
  const [appSettings, setAppSettings] = useState({
    title: '餐車跑攤行事曆',
    subtitle: '即時更新，追蹤美味！',
    logoUrl: '',
    lineId: '@516mdfqz'
  });

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState(null);
  const [previewImage, setPreviewImage] = useState(null); 
  const [isUploading, setIsUploading] = useState(false);
  const [isEditingSettings, setIsEditingSettings] = useState(false);
  
  const [editingEvent, setEditingEvent] = useState({ location: '', time: '', note: '', type: 'work' });
  const [tempSettings, setTempSettings] = useState({ ...appSettings });
  
  const photoInputRef = useRef(null);
  const logoInputRef = useRef(null);

  // 1. 檢查網址參數判斷是否開啟管理員模式
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('admin') === '1') {
      setIsAdmin(true);
    }
  }, []);

  // 2. 身份驗證
  useEffect(() => {
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (error) { console.error("Auth error:", error); }
    };
    initAuth();
    const unsubscribe = onAuthStateChanged(auth, (u) => { if (u) setUser(u); });
    return () => unsubscribe();
  }, []);

  // 3. 資料同步
  useEffect(() => {
    if (!user) return;
    
    const unsubEvents = onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'events'), (snap) => {
      const data = {}; snap.forEach(d => data[d.id] = d.data()); setEvents(data);
    });
    
    const unsubSettings = onSnapshot(doc(db, 'artifacts', appId, 'public', 'data', 'settings', 'general'), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setAppSettings(prev => ({ ...prev, ...data }));
        setTempSettings(prev => ({ ...prev, ...data }));
      }
    });

    const unsubPhotos = onSnapshot(collection(db, 'artifacts', appId, 'public', 'data', 'photos'), (snap) => {
      const data = [];
      snap.forEach(d => data.push({ id: d.id, ...d.data() }));
      setPhotos(data.sort((a,b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0)));
    });

    return () => { unsubEvents(); unsubSettings(); unsubPhotos(); };
  }, [user]);

  const handleFileUpload = async (e, type) => {
    if (!isAdmin) return;
    const file = e.target.files[0];
    if (!file || !user) return;
    if (file.size > 1024 * 1024) { alert("圖片太大了，請壓縮至 1MB 以內"); return; }

    setIsUploading(true);
    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64String = event.target.result;
      try {
        if (type === 'logo') {
          await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'settings', 'general'), { ...appSettings, logoUrl: base64String }, { merge: true });
        } else {
          await addDoc(collection(db, 'artifacts', appId, 'public', 'data', 'photos'), {
            url: base64String,
            title: file.name.split('.')[0] || "照片",
            createdAt: serverTimestamp()
          });
        }
      } catch (err) { console.error(err); } finally { setIsUploading(false); }
    };
    reader.readAsDataURL(file);
  };

  const saveSettings = async () => {
    if (!isAdmin) return;
    await setDoc(doc(db, 'artifacts', appId, 'public', 'data', 'settings', 'general'), tempSettings, { merge: true });
    setIsEditingSettings(false);
  };

  const saveEvent = async () => {
    if (!user || !selectedDate || !isAdmin) return;
    const docRef = doc(db, 'artifacts', appId, 'public', 'data', 'events', selectedDate);
    if (!editingEvent.location && !editingEvent.note && editingEvent.type !== 'rest') {
      await deleteDoc(docRef);
    } else {
      await setDoc(docRef, editingEvent);
    }
    setIsModalOpen(false);
  };

  const getGoogleMapsUrl = (location) => {
    if (!location) return null;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;
  };

  const renderCalendar = () => {
    const year = currentDate.getFullYear();
    const month = currentDate.getMonth();
    const firstDay = new Date(year, month, 1).getDay();
    const totalDays = new Date(year, month + 1, 0).getDate();
    const days = [];
    for (let i = 0; i < firstDay; i++) days.push(<div key={`e-${i}`} className="h-16 border border-orange-50 bg-gray-50/10"></div>);
    for (let d = 1; d <= totalDays; d++) {
      const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const event = events[dateKey];
      const isToday = new Date().toDateString() === new Date(year, month, d).toDateString();
      days.push(
        <div key={d} onClick={() => { 
          setSelectedDate(dateKey); 
          setEditingEvent(events[dateKey] || { location: '', time: '', note: '', type: 'work' }); 
          setIsModalOpen(true); 
        }}
          className="h-16 border border-orange-100 p-1 cursor-pointer transition-colors hover:bg-orange-50 relative bg-white overflow-hidden">
          <span className={`text-[10px] font-bold ${isToday ? 'bg-orange-600 text-white w-4 h-4 flex items-center justify-center rounded-full' : 'text-gray-400'}`}>{d}</span>
          {event && (
            <div className={`mt-0.5 p-0.5 rounded text-[8px] truncate border-l-2 ${event.type === 'work' ? 'bg-amber-50 text-amber-700 border-amber-500' : 'bg-gray-100 text-gray-500 border-gray-400'}`}>
              <div className="flex items-center gap-0.5">
                {event.type === 'work' && <MapPin size={6} className="shrink-0"/>}
                {event.type === 'rest' ? '店休' : event.location}
              </div>
            </div>
          )}
        </div>
      );
    }
    return days;
  };

  return (
    <div className="min-h-screen bg-[#FFFBF5] p-2 md:p-6 text-gray-800 flex justify-center font-sans">
      <div className="w-full max-w-sm bg-white rounded-[2.5rem] shadow-2xl overflow-hidden border border-orange-100 flex flex-col relative">
        
        {/* 管理員標籤 */}
        {isAdmin && (
          <div className="absolute top-0 left-0 right-0 bg-yellow-400 text-[10px] font-black text-center py-1 z-50 flex items-center justify-center gap-1 shadow-sm">
            <Lock size={10}/> 管理員編輯模式開啟中
          </div>
        )}

        {/* 上傳中遮罩 */}
        {isUploading && (
          <div className="absolute inset-0 bg-white/60 backdrop-blur-[2px] z-[60] flex flex-col items-center justify-center text-orange-600">
            <div className="animate-spin mb-2"><Upload size={32}/></div>
            <span className="font-black text-xs">處理中...</span>
          </div>
        )}

        {/* Header */}
        <div className={`bg-orange-600 p-6 text-white shadow-lg relative ${isAdmin ? 'pt-10' : ''}`}>
          <div className="flex justify-between items-start mb-4">
            <div className="flex gap-3 items-center">
              <input type="file" accept="image/*" ref={logoInputRef} onChange={(e) => handleFileUpload(e, 'logo')} className="hidden" />
              <div 
                onClick={() => isAdmin && logoInputRef.current.click()}
                className={`w-14 h-14 bg-white rounded-2xl p-1 shrink-0 shadow-inner flex items-center justify-center border-2 border-orange-400 overflow-hidden relative group ${isAdmin ? 'cursor-pointer' : ''}`}
              >
                {appSettings.logoUrl ? <img src={appSettings.logoUrl} className="max-h-full object-contain" /> : <Camera className="text-orange-200" size={20} />}
                {isAdmin && <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity"><Camera size={14}/></div>}
              </div>
              <div onClick={() => isAdmin && setIsEditingSettings(true)} className={isAdmin ? 'cursor-pointer' : ''}>
                <h1 className="text-lg font-black tracking-tight leading-tight flex items-center gap-1">
                  {appSettings.title} 
                  {isAdmin && <Edit2 size={12} className="opacity-50"/>}
                </h1>
                <p className="text-orange-100 text-[10px] font-medium opacity-90">{appSettings.subtitle}</p>
              </div>
            </div>
            
            <div className="flex items-center gap-1 bg-black/20 p-2 rounded-xl text-[10px] font-bold">
              <button onClick={()=>setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() - 1))}><ChevronLeft size={16}/></button>
              <span className="min-w-[40px] text-center">{currentDate.getMonth()+1}月</span>
              <button onClick={()=>setCurrentDate(new Date(currentDate.getFullYear(), currentDate.getMonth() + 1))}><ChevronRight size={16}/></button>
            </div>
          </div>

          <div className="flex gap-2">
            <a 
              href={`https://line.me/R/ti/p/~${appSettings.lineId.replace('@', '')}`} 
              target="_blank" 
              className="flex-1 bg-[#06C755] hover:bg-[#05b34d] text-white py-2.5 rounded-2xl flex items-center justify-center gap-2 shadow-lg transition-transform active:scale-95"
            >
              <MessageCircle size={18} fill="white" />
              <span className="text-xs font-black">LINE 官方帳號</span>
            </a>
            {isAdmin && (
              <button 
                onClick={() => setIsEditingSettings(true)}
                className="bg-white/20 hover:bg-white/30 text-white px-4 py-2.5 rounded-2xl text-[10px] font-black backdrop-blur-md"
              >
                <Settings size={14}/>
              </button>
            )}
          </div>
        </div>

        {/* 日曆 */}
        <div className="grid grid-cols-7 text-center text-[9px] font-black py-3 bg-orange-50/30 text-orange-500 uppercase">
          {['日','一','二','三','四','五','六'].map(d=><div key={d}>{d}</div>)}
        </div>
        <div className="grid grid-cols-7 border-l border-t border-orange-50">
          {renderCalendar()}
        </div>

        {/* 公告 */}
        <div className="p-6 bg-gray-50 flex-grow">
          <div className="flex justify-between items-center mb-5">
            <h3 className="font-black text-orange-600 flex items-center gap-2 text-xs tracking-widest uppercase italic"><FileText size={16}/> NEWS & MENU</h3>
            
            {isAdmin && (
              <>
                <input type="file" accept="image/*" ref={photoInputRef} onChange={(e) => handleFileUpload(e, 'photo')} className="hidden" />
                <button 
                  onClick={() => photoInputRef.current.click()}
                  className="text-[10px] bg-orange-600 text-white px-4 py-2 rounded-full font-black flex items-center gap-2 shadow-lg active:scale-95 transition-all"
                >
                  <Camera size={14}/> 上傳公告
                </button>
              </>
            )}
          </div>

          <div className="space-y-6 pb-20">
            {photos.length === 0 && (
              <div className="text-center py-10 text-gray-300 text-[10px] font-bold border-2 border-dashed rounded-3xl">
                目前尚無最新公告
              </div>
            )}
            
            {photos.map(p => (
              <div key={p.id} className="relative group rounded-3xl overflow-hidden border-4 border-white shadow-xl bg-white transition-all">
                <img src={p.url} className="w-full object-cover min-h-[160px] cursor-zoom-in" onClick={()=>setPreviewImage(p.url)} />
                {isAdmin && (
                  <button 
                    onClick={async(e)=>{e.stopPropagation(); if(confirm("確定刪除此照片？")) await deleteDoc(doc(db,'artifacts',appId,'public', 'data','photos',p.id));}}
                    className="absolute top-4 right-4 bg-red-500/80 text-white p-2.5 rounded-full backdrop-blur-md shadow-lg opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 size={16}/>
                  </button>
                )}
                <div className="p-4 text-center text-[11px] font-black text-gray-700">{p.title}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 設定視窗 */}
      {isEditingSettings && isAdmin && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-[70]" onClick={()=>setIsEditingSettings(false)}>
          <div className="bg-white rounded-[2.5rem] w-full max-w-xs overflow-hidden shadow-2xl" onClick={e=>e.stopPropagation()}>
            <div className="bg-orange-600 p-6 text-white font-black flex justify-between items-center text-xs tracking-widest">
              <span>基本資料設定</span>
              <X size={18} className="cursor-pointer" onClick={()=>setIsEditingSettings(false)}/>
            </div>
            <div className="p-8 space-y-4">
              <div className="space-y-2">
                <label className="text-[10px] font-black text-gray-400 uppercase">餐車名稱</label>
                <input className="w-full p-4 bg-gray-50 border-none rounded-2xl text-[11px] font-bold outline-none focus:ring-2 ring-orange-500" value={tempSettings.title} onChange={e=>setTempSettings({...tempSettings, title:e.target.value})} />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] font-black text-gray-400 uppercase">LINE ID</label>
                <input className="w-full p-4 bg-gray-50 border-none rounded-2xl text-[11px] font-bold outline-none focus:ring-2 ring-orange-500" value={tempSettings.lineId} onChange={e=>setTempSettings({...tempSettings, lineId:e.target.value})} />
              </div>
              <button onClick={saveSettings} className="w-full py-4 bg-orange-600 text-white font-black rounded-2xl shadow-xl active:scale-95 mt-4 transition-all">儲存設定</button>
            </div>
          </div>
        </div>
      )}

      {/* 圖片預覽 */}
      {previewImage && (
        <div className="fixed inset-0 bg-black/95 z-[100] flex items-center justify-center p-4" onClick={()=>setPreviewImage(null)}>
          <img src={previewImage} className="max-w-full max-h-[90vh] rounded-xl shadow-2xl animate-in zoom-in-95" />
          <button className="absolute top-8 right-8 text-white p-2 bg-white/10 rounded-full"><X size={32}/></button>
        </div>
      )}

      {/* 行程顯示/編輯視窗 */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50" onClick={()=>setIsModalOpen(false)}>
          <div className="bg-white rounded-[2.5rem] w-full max-w-xs overflow-hidden shadow-2xl animate-in fade-in zoom-in-95 duration-200" onClick={e=>e.stopPropagation()}>
            <div className="bg-orange-600 p-6 text-white font-black flex justify-between items-center text-xs tracking-widest">
              <span>{isAdmin ? '行程管理' : '當日行程'}：{selectedDate}</span>
              <X size={18} className="cursor-pointer" onClick={()=>setIsModalOpen(false)}/>
            </div>
            <div className="p-8 space-y-5">
              
              {/* 地圖導覽按鈕 */}
              {editingEvent.location && (
                <a 
                  href={getGoogleMapsUrl(editingEvent.location)}
                  target="_blank"
                  className="flex items-center justify-between w-full p-4 bg-blue-50 text-blue-600 rounded-2xl border-2 border-blue-100 hover:bg-blue-100 transition-colors group"
                >
                  <div className="flex items-center gap-3">
                    <div className="bg-blue-600 p-2 rounded-lg text-white shadow-md group-hover:scale-110 transition-transform">
                      <MapPin size={16} />
                    </div>
                    <div className="text-left">
                      <p className="text-[10px] font-black uppercase opacity-70">Google Maps</p>
                      <p className="text-[11px] font-black truncate max-w-[140px]">開啟地圖導覽</p>
                    </div>
                  </div>
                  <ExternalLink size={14} />
                </a>
              )}

              {isAdmin ? (
                // 管理員看到的表單
                <>
                  <div className="flex gap-2 p-1.5 bg-gray-100 rounded-2xl">
                    <button onClick={()=>setEditingEvent({...editingEvent, type:'work'})} className={`flex-1 py-2.5 rounded-xl text-[10px] font-black transition-all ${editingEvent.type==='work'?'bg-white text-orange-600 shadow-md':'text-gray-400'}`}>擺攤</button>
                    <button onClick={()=>setEditingEvent({...editingEvent, type:'rest'})} className={`flex-1 py-2.5 rounded-xl text-[10px] font-black transition-all ${editingEvent.type==='rest'?'bg-white text-gray-500 shadow-md':'text-gray-400'}`}>店休</button>
                  </div>
                  {editingEvent.type === 'work' && (
                    <div className="space-y-4">
                      <div className="relative">
                        <input className="w-full p-4 pl-11 bg-gray-50 border-none rounded-2xl text-[11px] font-bold outline-none focus:ring-2 ring-orange-500" value={editingEvent.location} onChange={e=>setEditingEvent({...editingEvent, location:e.target.value})} placeholder="擺攤地點" />
                        <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 text-orange-300" size={16} />
                      </div>
                      <input className="w-full p-4 bg-gray-50 border-none rounded-2xl text-[11px] font-bold outline-none focus:ring-2 ring-orange-500" value={editingEvent.time} onChange={e=>setEditingEvent({...editingEvent, time:e.target.value})} placeholder="營業時間" />
                    </div>
                  )}
                  <textarea className="w-full p-4 bg-gray-50 border-none rounded-2xl text-[11px] font-bold h-24 outline-none resize-none" value={editingEvent.note} onChange={e=>setEditingEvent({...editingEvent, note:e.target.value})} placeholder="備註事項..." />
                  <button onClick={saveEvent} className="w-full py-4 bg-orange-600 text-white font-black rounded-2xl shadow-xl active:scale-95 transition-all">更新行程資訊</button>
                </>
              ) : (
                // 客人看到的純資訊
                <div className="space-y-4 text-center">
                  {editingEvent.type === 'rest' ? (
                    <div className="py-10">
                      <p className="text-2xl font-black text-gray-300">今日店休</p>
                      <p className="text-gray-400 text-xs mt-2">休息是為了走更長遠的路</p>
                    </div>
                  ) : (
                    <>
                      <div className="bg-gray-50 p-4 rounded-2xl">
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">營業時間</p>
                        <p className="text-lg font-black text-orange-600">{editingEvent.time || '尚未填寫'}</p>
                      </div>
                      <div className="bg-gray-50 p-4 rounded-2xl">
                        <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-1">備註說明</p>
                        <p className="text-sm font-bold text-gray-600 leading-relaxed whitespace-pre-wrap">{editingEvent.note || '無特殊說明'}</p>
                      </div>
                    </>
                  )}
                  <button onClick={()=>setIsModalOpen(false)} className="w-full py-4 bg-gray-200 text-gray-500 font-black rounded-2xl active:scale-95 transition-all">關閉視窗</button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}