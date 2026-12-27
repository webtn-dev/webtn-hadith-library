/*
 * WEBTN Hadith Library
 * Copyright (c) 2026 Mr Google
 * Source: https://webtn.ahlamontada.com/
 * Hadith content and API: HadeethEnc (https://hadeethenc.com/)
 */

(function(){
  "use strict";

  var ROOT = document.getElementById("webtn-hadith-library");
  if(!ROOT || ROOT.dataset.initialized === "1") return;
  ROOT.dataset.initialized = "1";

  var API = "https://hadeethenc.com/api/v1";
  var PER_PAGE = 12;
  var FAV_KEY = "webtn_hadith_favorites_v1";
  var DAILY_KEY = "webtn_hadith_daily_v1";
  var LANG_KEY = "webtn_hadith_language_v1";
  var detailRequestId = 0, categoryRequestId = 0, searchRequestId = 0, dailyRequestId = 0;

  var $ = function(selector){
    return ROOT.querySelector(selector);
  };

  var state = {
    language:"ar",
    languages:[],
    categories:[],
    categoryId:null,
    categoryTitle:"",
    mode:"category",
    page:1,
    lastPage:1,
    total:0,
    results:[],
    searchPhrase:"",
    detail:null,
    previousView:"results",
    favorites:[],
    daily:null,
    loading:false
  };

  function escapeHTML(value){
    return String(value == null ? "" : value).replace(/[&<>"']/g,function(c){
      return {
        "&":"&amp;","<":"&lt;",">":"&gt;",
        '"':"&quot;","'":"&#39;"
      }[c];
    });
  }

  function toast(message){
    var box=$("#hl-toast");
    box.textContent=message;
    box.classList.remove("hl-hidden");
    clearTimeout(toast.timer);
    toast.timer=setTimeout(function(){
      box.classList.add("hl-hidden");
    },2600);
  }

  function setStatus(target,message,error){
    var el=typeof target==="string"?$(target):target;
    if(!el)return;
    el.innerHTML='<div class="hl-status '+(error?"hl-error":"")+'">'+
      (error?'<span class="hl-icon">error</span>':'<span class="hl-loading"></span>')+
      escapeHTML(message)+'</div>';
  }

  function apiURL(path,params){
    var url=new URL(API+path);
    Object.keys(params||{}).forEach(function(key){
      if(params[key]!==undefined && params[key]!==null){
        url.searchParams.set(key,params[key]);
      }
    });
    return url.toString();
  }

  function fetchJSON(path,params){
    var url=apiURL(path,params);
    return fetch(url,{method:"GET",headers:{Accept:"application/json"}})
      .then(function(response){
        if(response.status===204)return null;
        if(!response.ok){
          var error=new Error("HTTP "+response.status);
          error.status=response.status;
          throw error;
        }
        return response.json().catch(function(){throw new Error("Invalid JSON response from HadeethEnc API");});
      });
  }

  function loadFavorites(){
    try{
      var data=JSON.parse(localStorage.getItem(FAV_KEY)||"[]");
      return Array.isArray(data)?data:[];
    }catch(e){return [];}
  }

  function saveFavorites(){
    try{
      localStorage.setItem(FAV_KEY,JSON.stringify(state.favorites));
    }catch(e){
      toast("تعذر حفظ المفضلة في هذا المتصفح.");
    }
    updateFavoriteCount();
  }

  function isFavorite(id){
    return state.favorites.some(function(item){
      return String(item.id)===String(id);
    });
  }

  function updateFavoriteCount(){
    var count=state.favorites.length;
    $("#hl-fav-count").textContent=count;
    $("#hl-stat-favorites").textContent=count;
  }

  function toggleFavorite(item){
    var id=String(item.id);
    var index=state.favorites.findIndex(function(x){
      return String(x.id)===id;
    });

    if(index>=0){
      state.favorites.splice(index,1);
      toast("تم حذف الحديث من المفضلة.");
    }else{
      state.favorites.unshift({
        id:id,
        title:item.title||"حديث نبوي",
        language:state.language
      });
      toast("تمت إضافة الحديث إلى المفضلة.");
    }
    saveFavorites();

    var button=$("#hl-detail-favorite");
    if(button && state.detail){
      button.innerHTML='<span class="hl-icon">'+
        (isFavorite(state.detail.id)?"bookmark_added":"bookmark_add")+
        '</span> '+(isFavorite(state.detail.id)?"إزالة من المفضلة":"إضافة للمفضلة");
    }

    if(state.mode==="favorites") renderFavorites();
    else renderResults();
  }

  function showView(name){
    ["home","results","detail"].forEach(function(view){
      $("#hl-"+view+"-view").classList.toggle("hl-hidden",view!==name);
    });
  }

  function showHome(){
    state.mode="category";
    state.categoryId=null;
    state.page=1;
    renderCategories();
    showView("home");
  }

  function loadLanguages(){
    return fetchJSON("/languages").then(function(data){
      if(!Array.isArray(data))throw new Error("Invalid languages response");
      state.languages=data;
      var select=$("#hl-language");
      select.innerHTML="";
      data.forEach(function(lang){
        var option=document.createElement("option");
        option.value=lang.code;
        option.textContent=lang.native;
        select.appendChild(option);
      });
      var saved="ar";
      try{saved=localStorage.getItem(LANG_KEY)||"ar";}catch(e){}
      if(data.some(function(x){return x.code===saved;})){
        state.language=saved;
      }else{
        state.language="ar";
      }
      select.value=state.language;
      $("#hl-stat-languages").textContent=data.length;
    });
  }

  function loadCategories(){
    setStatus("#hl-categories","جاري تحميل التصنيفات...");
    return fetchJSON("/categories/list/",{language:state.language})
      .then(function(data){
        state.categories=Array.isArray(data)?data:[];
        $("#hl-stat-categories").textContent=state.categories.length;
        renderCategories();
      });
  }

function renderCategories(){
  var container=$("#hl-categories");
  container.innerHTML="";

  if(!state.categories.length){
    setStatus(container,"لا توجد تصنيفات متاحة.");
    return;
  }

  var map={};
  state.categories.forEach(function(cat){
    map[String(cat.id)]=cat;
  });

  function depth(cat){
    var d=0;
    var parent=cat.parent_id;
    var guard=0;
    while(parent && map[String(parent)] && guard++<20){
      d++;
      parent=map[String(parent)].parent_id;
    }
    return Math.min(d,5);
  }

  state.categories.forEach(function(cat){
    var d=depth(cat);
    var button=document.createElement("button");
    button.type="button";
    button.className="hl-cat"+
      (String(state.categoryId)===String(cat.id)?" active":"");
    button.style.paddingRight=(10+d*13)+"px";
    button.innerHTML=
      '<span>'+escapeHTML(cat.title)+'</span>'+
      '<span class="hl-cat-count">'+
      escapeHTML(cat.hadeeths_count||"")+'</span>';

    button.addEventListener("click",function(){
      loadCategory(cat.id,cat.title,1);
    });

    container.appendChild(button);
  });
}

  function loadCategory(id,title,page){
    var requestId=++categoryRequestId;
    state.mode="category";
    state.categoryId=String(id);
    state.categoryTitle=title;
    state.page=page||1;
    state.searchPhrase="";
    state.previousView="results";
    showView("results");
    $("#hl-results-title").textContent=title;
    $("#hl-current-breadcrumb").textContent=title;
    setStatus("#hl-results","جاري تحميل الأحاديث...");
    $("#hl-pagination").innerHTML="";
    renderCategories();

    fetchJSON("/hadeeths/list/",{
      language:state.language,
      category_id:id,
      page:state.page,
      per_page:PER_PAGE
    }).then(function(response){
      if(requestId!==categoryRequestId)return;
      state.results=Array.isArray(response.data)?response.data:[];
      var meta=response.meta||{};
      state.page=Number(meta.current_page)||state.page;
      state.lastPage=Number(meta.last_page)||1;
      state.total=Number(meta.total_items)||state.results.length;
      $("#hl-results-count").textContent=
        "عدد الأحاديث: "+state.total;
      renderResults();
      renderPagination();
    }).catch(function(error){
      if(requestId!==categoryRequestId)return;
      state.results=[];
      setStatus("#hl-results",
        error.status===404?"لا توجد أحاديث في هذا التصنيف.":"تعذر تحميل الأحاديث. تحقق من اتصالك بالإنترنت ثم أعد المحاولة.",
        true);
    });
  }

  function searchHadiths(phrase){
    var requestId=++searchRequestId;
    phrase=String(phrase||"").trim();
    if(phrase.length<3 || phrase.length>120){
      toast("اكتب عبارة بحث من 3 إلى 120 حرفاً.");
      return;
    }
    state.mode="search";
    state.searchPhrase=phrase;
    state.page=1;
    state.categoryId=null;
    state.previousView="results";
    showView("results");
    $("#hl-results-title").textContent="نتائج البحث";
    $("#hl-current-breadcrumb").textContent="نتائج البحث";
    setStatus("#hl-results","جاري البحث في الموسوعة...");
    $("#hl-pagination").innerHTML="";
    renderCategories();

    fetchJSON("/hadeeths/search/",{
      language:state.language,
      phrase:phrase
    }).then(function(data){
      if(requestId!==searchRequestId)return;
      state.results=Array.isArray(data)?data:[];
      state.total=state.results.length;
      state.lastPage=Math.max(1,Math.ceil(state.total/PER_PAGE));
      state.page=1;
      $("#hl-results-count").textContent=
        "نتائج البحث: "+state.total;
      renderResults();
      renderPagination();
    }).catch(function(error){
      if(requestId!==searchRequestId)return;
      state.results=[];
      if(error.status===204 || error.status===404){
        setStatus("#hl-results","لم نعثر على نتائج مطابقة. جرّب كلمات أخرى.");
      }else{
        setStatus("#hl-results","تعذر تنفيذ البحث. حاول مرة أخرى.",true);
      }
    });
  }

  function renderResults(){
    var container=$("#hl-results");
    container.innerHTML="";

    var data=state.results||[];
    if(state.mode==="favorites"){
      renderFavorites();
      return;
    }

    if(state.mode==="search"){
      var start=(state.page-1)*PER_PAGE;
      data=data.slice(start,start+PER_PAGE);
    }

    if(!data.length){
      setStatus(container,"لا توجد أحاديث لعرضها.");
      return;
    }

    data.forEach(function(item){
      var card=document.createElement("article");
      card.className="hl-result";
      var excerpt=item.hadith_text||item.hadeeth||"";
      card.innerHTML=
        '<button type="button" class="hl-result-title">'+
          escapeHTML(item.title||"حديث نبوي")+
        '</button>'+
        '<p class="hl-result-excerpt">'+
          escapeHTML(excerpt.slice(0,260))+
          (excerpt.length>260?"…":"")+
        '</p>'+
        '<div class="hl-result-foot">'+
          '<span class="hl-result-id">رقم الحديث: '+escapeHTML(item.id)+'</span>'+
          '<button type="button" class="hl-fav-mini '+(isFavorite(item.id)?"saved":"")+
          '" title="إضافة أو إزالة من المفضلة" aria-label="المفضلة">'+
          '<span class="hl-icon">'+(isFavorite(item.id)?"bookmark_added":"bookmark_add")+'</span>'+
          '</button>'+
        '</div>';

      card.querySelector(".hl-result-title").addEventListener("click",function(){
        openHadith(item.id);
      });
      card.querySelector(".hl-fav-mini").addEventListener("click",function(){
        toggleFavorite(item);
      });
      container.appendChild(card);
    });
  }

  function renderFavorites(){
    state.mode="favorites";
    showView("results");
    $("#hl-results-title").textContent="الأحاديث المحفوظة";
    $("#hl-current-breadcrumb").textContent="المفضلة";
    $("#hl-results-count").textContent=
      "عدد الأحاديث: "+state.favorites.length;
    $("#hl-pagination").innerHTML="";
    var container=$("#hl-results");
    container.innerHTML="";

    if(!state.favorites.length){
      setStatus(container,"لم تحفظ أي حديث بعد. يمكنك إضافة الأحاديث إلى المفضلة أثناء التصفح.");
      return;
    }

    state.favorites.forEach(function(item){
      var card=document.createElement("article");
      card.className="hl-result";
      card.innerHTML=
        '<button type="button" class="hl-result-title">'+
        escapeHTML(item.title||"حديث محفوظ")+'</button>'+
        '<div class="hl-result-foot">'+
        '<span class="hl-result-id">رقم الحديث: '+escapeHTML(item.id)+'</span>'+
        '<button type="button" class="hl-fav-mini saved" aria-label="إزالة من المفضلة">'+
        '<span class="hl-icon">bookmark_remove</span></button></div>';
      card.querySelector(".hl-result-title").addEventListener("click",function(){
        openHadith(item.id);
      });
      card.querySelector(".hl-fav-mini").addEventListener("click",function(){
        toggleFavorite(item);
      });
      container.appendChild(card);
    });
  }

  function renderPagination(){
    var container=$("#hl-pagination");
    container.innerHTML="";
    var last=state.lastPage;
    if(last<=1)return;

    function addPage(label,page,disabled,active){
      var button=document.createElement("button");
      button.type="button";
      button.className="hl-page"+(active?" active":"");
      button.textContent=label;
      button.disabled=!!disabled;
      button.addEventListener("click",function(){
        if(state.mode==="category"){
          loadCategory(state.categoryId,state.categoryTitle,page);
        }else if(state.mode==="search"){
          state.page=page;
          renderResults();
          renderPagination();
          window.scrollTo({top:ROOT.getBoundingClientRect().top+window.scrollY-20,behavior:"smooth"});
        }
      });
      container.appendChild(button);
    }

    addPage("السابق",state.page-1,state.page<=1,false);
    var first=Math.max(1,state.page-2);
    var end=Math.min(last,state.page+2);

    if(first>1){
      addPage("1",1,false,state.page===1);
      if(first>2){
        var dots=document.createElement("span");
        dots.textContent="…";
        container.appendChild(dots);
      }
    }

    for(var p=first;p<=end;p++){
      addPage(String(p),p,false,p===state.page);
    }

    if(end<last){
      if(end<last-1){
        var dots2=document.createElement("span");
        dots2.textContent="…";
        container.appendChild(dots2);
      }
      addPage(String(last),last,false,state.page===last);
    }

    addPage("التالي",state.page+1,state.page>=last,false);
  }

  function openHadith(id){
    var requestId=++detailRequestId;
    var requestedLanguage=state.language;
    showView("detail");
    state.detail=null;
    setStatus("#hl-detail-content","جاري تحميل تفاصيل الحديث...");
    fetchJSON("/hadeeths/one/",{id:id,language:requestedLanguage})
      .then(function(data){
        if(!data)throw new Error("Empty hadeeth response");
        if(requestedLanguage==="ar")return data;
        return fetchJSON("/hadeeths/one/",{id:id,language:"ar"})
          .then(function(arabic){if(arabic)data.arabic_details=arabic;return data;})
          .catch(function(){return data;});
      }).then(function(data){
        if(requestId!==detailRequestId)return;
        state.detail=data;
        renderDetail(data);
      }).catch(function(error){
        if(requestId!==detailRequestId)return;
        setStatus("#hl-detail-content",error.status===404?"هذا الحديث غير متاح باللغة المختارة.":"تعذر تحميل تفاصيل الحديث.",true);
      });
  }

  function renderDetail(data){
    var container=$("#hl-detail-content");
    var html=
      '<article class="hl-detail">'+
        '<div class="hl-detail-top">'+
          '<span class="hl-badge"><span class="hl-icon">menu_book</span> الحديث رقم '+escapeHTML(data.id)+'</span>'+
          '<button type="button" class="hl-btn hl-btn-light" data-action="back">'+
            '<span class="hl-icon">arrow_forward</span> العودة'+
          '</button>'+
        '</div>'+
        '<h2>'+escapeHTML(data.title||"حديث نبوي")+'</h2>'+
        '<div class="hl-badges">'+
          (data.grade?'<span class="hl-badge grade">الدرجة: '+escapeHTML(data.grade)+'</span>':'')+
          (data.attribution?'<span class="hl-badge">التخريج: '+escapeHTML(data.attribution)+'</span>':'')+
        '</div>'+
        (data.hadeeth_intro?'<div class="hl-detail-block"><h3><span class="hl-icon">person</span> مقدمة الحديث</h3><p>'+escapeHTML(data.hadeeth_intro)+'</p></div>':'')+
        '<div class="hl-hadeeth">'+escapeHTML(data.hadeeth||"")+'</div>';

    if(data.explanation){
      html+='<div class="hl-detail-block"><h3><span class="hl-icon">menu_book</span> شرح الحديث</h3><p>'+escapeHTML(data.explanation)+'</p></div>';
    }

    if(Array.isArray(data.hints)&&data.hints.length){
      html+='<div class="hl-detail-block"><h3><span class="hl-icon">lightbulb</span> فوائد الحديث</h3><ul>'+
        data.hints.map(function(x){return "<li>"+escapeHTML(x)+"</li>";}).join("")+
        '</ul></div>';
    }

    var arabicDetails=data.arabic_details||{};
    var wordMeanings=data.words_meanings||data.words_meanings_ar||arabicDetails.words_meanings||[];
    if(Array.isArray(wordMeanings)&&wordMeanings.length){
      html+='<div class="hl-detail-block"><h3><span class="hl-icon">dictionary</span> معاني الكلمات'+(state.language!=="ar"?' <small>(بالعربية)</small>':'')+'</h3><div class="hl-words">'+
        wordMeanings.map(function(word){
          return '<div class="hl-word"><strong>'+escapeHTML(word.word)+'</strong><span>'+escapeHTML(word.meaning)+'</span></div>';
        }).join("")+
        '</div></div>';
    }

    var referenceText=data.reference||arabicDetails.reference||"";
    if(referenceText){
      html+='<div class="hl-detail-block"><h3><span class="hl-icon">library_books</span> المصادر والمراجع'+(state.language!=="ar"?' <small>(بالعربية)</small>':'')+'</h3><p class="hl-reference">'+escapeHTML(referenceText)+'</p></div>';
    }
    if(state.language!=="ar" && (data.hadeeth_ar||data.explanation_ar||arabicDetails.hadeeth)){
      html+='<div class="hl-detail-block"><h3><span class="hl-icon">translate</span> النص العربي الأصلي</h3>'+
        ((data.hadeeth_ar||arabicDetails.hadeeth)?'<p>'+escapeHTML(data.hadeeth_ar||arabicDetails.hadeeth)+'</p>':'')+
        ((data.explanation_ar||arabicDetails.explanation)?'<p style="margin-top:12px">'+escapeHTML(data.explanation_ar||arabicDetails.explanation)+'</p>':'')+
        '</div>';
    }

    html+='<div class="hl-detail-actions">'+
      '<button type="button" class="hl-btn hl-btn-primary" id="hl-detail-favorite">'+
        '<span class="hl-icon">'+(isFavorite(data.id)?"bookmark_added":"bookmark_add")+'</span> '+
        (isFavorite(data.id)?"إزالة من المفضلة":"إضافة للمفضلة")+
      '</button>'+
      '<button type="button" class="hl-btn hl-btn-soft" id="hl-copy-hadith">'+
        '<span class="hl-icon">content_copy</span> نسخ الحديث'+
      '</button>'+
      '<button type="button" class="hl-btn hl-btn-soft" id="hl-share-hadith">'+
        '<span class="hl-icon">share</span> مشاركة'+
      '</button>'+
      '<a class="hl-btn hl-btn-light" href="https://hadeethenc.com/ar/browse/hadith/'+encodeURIComponent(data.id)+'" target="_blank" rel="noopener noreferrer">'+
        '<span class="hl-icon">open_in_new</span> المصدر الأصلي'+
      '</a>'+
      '</div>'+
      '<div class="hl-credit">المصدر العلمي: موسوعة الأحاديث النبوية – HadeethEnc.com</div>'+
      '</article>';

    container.innerHTML=html;

    $("#hl-detail-favorite").addEventListener("click",function(){
      toggleFavorite(data);
    });

    $("#hl-copy-hadith").addEventListener("click",function(){
      var text=(data.title||"")+"\n\n"+(data.hadeeth||"")+
        "\n\nالدرجة: "+(data.grade||"غير مذكورة")+
        "\nالمصدر: HadeethEnc.com";
      copyText(text);
    });

    $("#hl-share-hadith").addEventListener("click",function(){
      var text=(data.title||"حديث نبوي")+"\n"+(data.hadeeth||"");
      if(navigator.share){
        navigator.share({title:data.title||"حديث نبوي",text:text})
          .catch(function(){});
      }else{
        copyText(text);
      }
    });
  }

  function copyText(text){
    if(navigator.clipboard && window.isSecureContext){
      navigator.clipboard.writeText(text).then(function(){
        toast("تم نسخ النص بنجاح.");
      }).catch(function(){
        fallbackCopy(text);
      });
    }else{
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text){
    var area=document.createElement("textarea");
    area.value=text;
    area.style.position="fixed";
    area.style.opacity="0";
    document.body.appendChild(area);
    area.select();
    try{
      if(document.execCommand("copy"))toast("تم نسخ النص.");
      else toast("تعذر النسخ تلقائياً.");
    }catch(e){
      toast("تعذر النسخ تلقائياً.");
    }
    area.remove();
  }

  function loadDaily(){
    var requestId=++dailyRequestId;
    var language=state.language;
    var now=new Date();
var today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,"0"),String(now.getDate()).padStart(2,"0")].join("-");
    try{$("#hl-daily-date").textContent=new Intl.DateTimeFormat(state.language||"ar",{dateStyle:"full"}).format(now);}
    catch(e){$("#hl-daily-date").textContent=today;}

    try{
      var cached=JSON.parse(localStorage.getItem(DAILY_KEY)||"null");
      if(cached && cached.date===today &&
   cached.language===language && cached.id){
        loadDailyDetails(cached.id,language,requestId);
        return;
      }
    }catch(e){}

    if(!state.categories.length){
      setStatus("#hl-daily-content","تعذر تحديد حديث اليوم حالياً.");
      return;
    }

    var usable=state.categories.filter(function(cat){
      return Number(cat.hadeeths_count)>0;
    });
    if(!usable.length){
      setStatus("#hl-daily-content","لا تتوفر بيانات كافية لعرض حديث اليوم.");
      return;
    }

    var category=usable[Math.floor(Math.random()*usable.length)];

    fetchJSON("/hadeeths/list/",{
      language:language,
      category_id:category.id,
      page:1,
      per_page:20
    }).then(function(response){
      if(requestId!==dailyRequestId)return;
      var items=response.data||[];
      if(!items.length)throw new Error("No hadiths");
      var item=items[Math.floor(Math.random()*items.length)];
      try{localStorage.setItem(DAILY_KEY,JSON.stringify({date:today,id:item.id,language:language}));}catch(e){}
      loadDailyDetails(item.id,language,requestId);
    }).catch(function(){
      if(requestId!==dailyRequestId)return;
      setStatus("#hl-daily-content","تعذر تحميل حديث اليوم. يمكنك إعادة المحاولة لاحقاً.",true);
    });
  }

  function loadDailyDetails(id,language,requestId){
    fetchJSON("/hadeeths/one/",{id:id,language:language})
      .then(function(data){
        if(requestId!==dailyRequestId)return;
        state.daily=data;
        renderDaily(data);
      }).catch(function(){
        if(requestId!==dailyRequestId)return;
        setStatus("#hl-daily-content","تعذر تحميل الحديث اليوم.");
      });
  }

  function renderDaily(data){
    $("#hl-daily-content").innerHTML=
      '<div class="hl-daily-text">'+escapeHTML(data.hadeeth||data.title||"")+'</div>'+
      '<div class="hl-daily-meta">'+
      (data.grade?"درجة الحديث: "+escapeHTML(data.grade):"")+
      (data.attribution?" · "+escapeHTML(data.attribution):"")+
      '</div>'+
      '<div class="hl-detail-actions">'+
      '<button type="button" class="hl-btn hl-btn-gold" id="hl-daily-open">'+
      '<span class="hl-icon">menu_book</span> قراءة الشرح والفوائد</button>'+
      '<button type="button" class="hl-btn hl-btn-light" id="hl-daily-copy">'+
      '<span class="hl-icon">content_copy</span> نسخ الحديث</button>'+
      '</div>';

    $("#hl-daily-open").addEventListener("click",function(){
      openHadith(data.id);
    });
    $("#hl-daily-copy").addEventListener("click",function(){
      copyText((data.hadeeth||"")+"\n\nالمصدر: HadeethEnc.com");
    });
  }

  function changeLanguage(language){
    if(language===state.language)return;
    detailRequestId++;
    state.language=language;
    try{localStorage.setItem(LANG_KEY,language);}catch(e){}
    state.detail=null;
    state.daily=null;
    loadCategories().then(function(){
      loadDaily();
      if(state.mode==="search"){
        searchHadiths(state.searchPhrase);
      }else if(state.mode==="favorites"){
        renderFavorites();
      }else if(state.mode==="category" && state.categoryId){
        var cat=state.categories.find(function(x){
          return String(x.id)===String(state.categoryId);
        });
        loadCategory(state.categoryId,cat?cat.title:state.categoryTitle,state.page);
      }else{
        showHome();
      }
    }).catch(function(){
      toast("تعذر تحميل تصنيفات اللغة المختارة.");
    });
  }

  $("#hl-search-form").addEventListener("submit",function(event){
    event.preventDefault();
    searchHadiths($("#hl-search-input").value);
  });

  $("#hl-language").addEventListener("change",function(){
    changeLanguage(this.value);
  });

  $("#hl-home-button").addEventListener("click",showHome);
  $("#hl-favorites-button").addEventListener("click",renderFavorites);

  ROOT.addEventListener("click",function(event){
    var action=event.target.closest("[data-action]");
    if(!action)return;
    if(action.dataset.action==="home")showHome();
    if(action.dataset.action==="back"){
      if(state.mode==="favorites")renderFavorites();
      else if(state.mode==="search"){
        showView("results");
      }else if(state.categoryId){
        showView("results");
      }else{
        showHome();
      }
    }
  });

  function initialize(){
    state.favorites=loadFavorites();
    updateFavoriteCount();

    loadLanguages().then(function(){
      return loadCategories();
    }).then(function(){
      loadDaily();
      showHome();
    }).catch(function(error){
      console.error("WEBTN Hadith Library:",error);
      setStatus("#hl-categories","تعذر الاتصال بالموسوعة. تحقق من اتصال الإنترنت وأعد تحميل الصفحة.",true);
      setStatus("#hl-daily-content","تعذر تحميل حديث اليوم.",true);
    });
  }

  initialize();
})();
