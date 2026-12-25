'use strict';
const $=id=>document.getElementById(id),labels={'prices:read':'Просмотр цен','api:export':'Выгрузка через API','widget:embed':'Калькулятор на сайте партнёра'};
let account=null,csrf='',activeTab='',catalog=null,baseRevision='',activationToken=location.hash.startsWith('#activate=')?location.hash.slice(10):'';
const loginQuery=new URLSearchParams(location.search);
if(activationToken)history.replaceState(null,'',location.pathname+(loginQuery.get('view')==='kits'?'?view=kits':''));

// The employee list is separate from application approval and partner scopes.
const ruSite=['yellow-batt.ru','www.yellow-batt.ru','127.0.0.1','localhost'].includes(location.hostname);
const staffLogin=ruSite&&(loginQuery.get('view')==='kits'||location.hash==='#kits');
if(staffLogin){
  document.querySelector('header span').textContent='Кабинет YELLOW';
  document.title='Кабинет сотрудника · YELLOW';
  if(loginQuery.get('setup')==='1'&&!activationToken){
    message('Браузер обновил страницу без кода активации. Откройте исходную ссылку приглашения повторно в этом же браузере.',true);
  }
  $('apply').hidden=true;
  $('login').querySelector('h1').textContent='Вход для сотрудников';
}
function portalChange(event){
  if(!('BroadcastChannel' in window))return;
  const bus=new BroadcastChannel('yellow-portal');
  bus.postMessage(event);bus.close();
}
async function kitApi(path,data){
  const res=await fetch('/calc/api/kits/'+path,{
    credentials:'same-origin',cache:'no-store',redirect:'error',
    method:data?'POST':'GET',headers:data?{'Content-Type':'application/json','X-CSRF-Token':csrf}:{},
    body:data?JSON.stringify(data):undefined
  });
  const result=await res.json();
  if(!res.ok)throw Error(result.message||'Нет доступа к управлению каталогом.');
  return result;
}
async function staffOverview(w){
  if(!ruSite)return;
  const member=account;
  let state;
  try{state=await kitApi('status')}catch{
    if(staffLogin&&member===account)message('Не удалось проверить доступ к каталогу. Повторите вход позже.',true);
    return;
  }
  if(activeTab!=='overview'||member!==account)return;
  if(!state.access){
    if(staffLogin)card(w,'Для доступа к перемычкам обратитесь к администратору YELLOW.');
    return;
  }
  document.querySelector('header span').textContent='Кабинет YELLOW';
  const c=card(w,'Каталог перемычек');
  w.prepend(c);
  if(account.role!=='admin'){
    $('account-title').textContent='Кабинет сотрудника';
    $('account-rights').textContent=account.email+' · Каталог перемычек';
  }
  c.append(el('p','Каталог подключён. Можно вернуться в открытую вкладку расчёта или открыть новый расчёт.'));
  const link=el('a','Открыть каталог в калькуляторе');link.href='/calc#kits';c.append(link);
  if(!state.manager)return;
  const tools=el('div',undefined,'actions'),list=el('div');
  c.append(tools,list);
  button(tools,'Доступ сотрудников',async()=>{
    if(list.childElementCount){list.replaceChildren();return}
    const result=await kitApi('staff');
    if(member!==account||!c.isConnected)return;
    const hint=el('p','Проверяйте принадлежность к компании до выдачи доступа. Обычная партнёрская заявка его не даёт.');
    list.append(hint);
    const input=field(list,'Рабочая почта нового сотрудника','staff-email','','email');
    const actions=el('div',undefined,'actions');list.append(actions);
    button(actions,'Создать приглашение',async()=>{
      if(!input.value.trim()||!input.reportValidity())throw Error('Введите рабочую почту.');
      if(!confirm('Подтверждаете, что '+input.value.trim()+' принадлежит сотруднику? Он получит доступ к каталогу перемычек.'))return;
      const r=await kitApi('staff',{action:'invite',email:input.value.trim()});
      input.value='';
      secret(list,'Передайте ссылку только этому сотруднику. Она действует 24 часа. Письмо автоматически не отправляется.',r.activation_url.replace('/admin/#activate=', '/admin/?view=kits&setup=1#activate='));
      portalChange('staff');
    });
    table(list,['Учётная запись','Каталог','Действие'],result.users.map(u=>{
      const control=el('span');
      if(u.id!==member.id&&u.active){
        button(control,u.confirmed?'Отозвать':'Подтвердить сотрудника',async()=>{
          if(!confirm((u.confirmed?'Отозвать доступ к перемычкам у ':'Подтвердить сотрудника и открыть доступ к перемычкам для ')+u.email+'?'))return;
          await kitApi('staff',{action:u.confirmed?'revoke':'grant',id:u.id});
          list.replaceChildren();portalChange('staff');message('Доступ обновлён.');
        },'secondary');
      }
      return [u.email,!u.active?'Отключён':u.confirmed?'Есть доступ':'Нет доступа',control];
    }));
  },'secondary');
}

function el(tag,text,cls){const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;}
function message(text,error=false){$('message').textContent=text;$('message').className=error?'error':'';$('message').hidden=false;}
async function api(path,data){const response=await fetch('/admin/api/'+path,{method:data===undefined?'GET':'POST',headers:data===undefined?{}:{'Content-Type':'application/json','X-CSRF-Token':csrf},body:data===undefined?undefined:JSON.stringify(data),credentials:'same-origin'});const result=await response.json();if(!response.ok){if(response.status===401&&account){account=null;showAuth();}throw Error(result.message||result.error||'Ошибка запроса');}return result;}
function formData(form){return Object.fromEntries(new FormData(form));}
async function busy(button,fn){button.disabled=true;try{await fn();}catch(e){message(e.message,true);}finally{button.disabled=false;}}
function showAuth(){ $('workspace').replaceChildren();$('auth').hidden=!!activationToken;$('activation').hidden=!activationToken;$('cabinet').hidden=true;$('logout').hidden=true;}
function field(form,label,name,value='',type='text'){const l=el('label',label),input=el(type==='textarea'?'textarea':type==='select'?'select':'input');input.name=name;if(type!=='textarea'&&type!=='select')input.type=type;input.value=value;l.append(input);form.append(l);return input;}
function select(form,label,name,options,value){const input=field(form,label,name,'','select');for(const [key,text] of options){const o=el('option',text);o.value=key;input.append(o);}input.value=value;return input;}
function checks(form,items,selected=[]){const group=el('div',undefined,'checks');for(const [name,title] of Object.entries(items)){const l=el('label'),input=el('input');input.type='checkbox';input.value=name;input.checked=selected.includes(name);l.append(input,document.createTextNode(title));group.append(l);}form.append(group);return ()=>[...group.querySelectorAll('input:checked')].map(i=>i.value);}
function button(parent,text,action,cls=''){const b=el('button',text,cls);b.type='button';b.onclick=()=>busy(b,action);parent.append(b);return b;}
function secret(parent,text,value){const box=el('div',undefined,'secret');box.append(el('p',text));const input=el('input');input.value=value;input.readOnly=true;box.append(input);button(box,'Копировать',async()=>{await navigator.clipboard.writeText(value);message('Скопировано');},'secondary');parent.prepend(box);}
function card(parent,title){const c=el('div',undefined,'card');if(title)c.append(el('h2',title));parent.append(c);return c;}
function has(p){return account.role==='admin'||account.permissions.includes(p);}
function table(parent,headers,rows){const wrap=el('div',undefined,'table-wrap'),t=el('table'),head=el('tr');headers.forEach(h=>head.append(el('th',h)));t.append(head);for(const row of rows){const tr=el('tr');for(const value of row){const td=el('td');td.append(value instanceof Node?value:document.createTextNode(String(value??'')));tr.append(td);}t.append(tr);}wrap.append(t);parent.append(wrap);}
function loginView(){ $('auth').hidden=true;$('activation').hidden=true;$('cabinet').hidden=false;$('logout').hidden=false;$('account-title').textContent=account.role==='admin'?'Кабинет администратора':'Кабинет партнёра';$('account-rights').textContent=account.email+' · '+(account.role==='admin'?'Полный доступ':account.permissions.map(x=>labels[x]).join(', ')||'Права пока не назначены');const tabs=[['overview','Обзор']];if(account.role==='admin')tabs.push(['applications','Заявки'],['users','Пользователи'],['catalog','База батарей']);if(has('prices:read'))tabs.push(['prices','Цены']);if(has('api:export'))tabs.push(['keys','API']);if(has('widget:embed'))tabs.push(['widgets','Конфигуратор']);if(account.role==='admin')tabs.push(['audit','Журнал']);$('nav').replaceChildren();for(const [id,title] of tabs){const b=button($('nav'),title,()=>openTab(id));b.dataset.tab=id;}openTab(tabs.some(t=>t[0]===activeTab)?activeTab:'overview').catch(e=>message(e.message,true));}
async function openTab(tab){activeTab=tab;document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-current',String(b.dataset.tab===tab)));const w=$('workspace');w.replaceChildren();if(tab==='overview'){staffOverview(w);if(staffLogin&&account.role!=='admin')return;const d=await api('overview'),c=card(w,'Доступ и данные');c.append(el('p','Моделей в каталоге: '+d.catalog_models),el('p',d.prices_ready?'Прайс загружен. Просмотр доступен пользователям с правом «Просмотр цен».':'Прайс пока не загружен. Права на цены можно назначить в разделе пользователей.'),el('p','Партнёры подают заявку; администратор одобряет её и выдаёт ссылку установки пароля.'));return;}
if(tab==='applications'){const d=await api('applications');if(!d.applications.length)card(w,'Новых заявок нет');for(const a of d.applications){const c=card(w,a.company);c.append(el('p',a.email+' · '+a.website),el('p',a.message),el('p','Статус: '+a.status));if(a.status==='pending'){const selected=checks(c,labels);const actions=el('div',undefined,'actions');c.append(actions);button(actions,'Одобрить',async()=>{const r=await api('application-review',{id:a.id,decision:'approve',permissions:selected()});await openTab(tab);secret(w,'Передайте эту одноразовую ссылку на '+r.email+'. Срок действия — 24 часа. Письмо автоматически не отправляется.',r.activation_url);});button(actions,'Отклонить',async()=>{await api('application-review',{id:a.id,decision:'reject'});await openTab(tab);},'secondary');}}return;}
if(tab==='users'){const d=await api('users');for(const u of d.users){const c=card(w,u.email),role=select(c,'Роль','role',[['partner','Партнёр'],['admin','Администратор']],u.role),status=select(c,'Статус','active',[['true','Активен'],['false','Отключён']],String(!!u.active)),grants=checks(c,labels,u.permissions);const actions=el('div',undefined,'actions');c.append(actions);button(actions,'Сохранить права',async()=>{await api('user-update',{id:u.id,role:role.value,active:status.value==='true',permissions:grants()});message('Права обновлены. Существующие сеансы пользователя завершены.');await openTab(tab);});button(actions,'Ссылка установки пароля',async()=>{const r=await api('password-link',{id:u.id});secret(c,'Ссылка действует 24 часа и используется один раз.',r.activation_url);},'secondary');}return;}
if(tab==='catalog'){const d=await api('catalog');catalog=d.dataset;baseRevision=catalog.revision;const c=card(w,'Редактор базы батарей');c.append(el('p','Ревизия: '+baseRevision+'. Сначала проверьте изменения, затем опубликуйте.'));const model=select(c,'Модель','model',catalog.models.map(m=>[m.id,m.id]),catalog.models[0].id);const editor=field(c,'Данные модели (JSON)','model-json','','textarea');editor.className='json-editor';const revision=field(c,'Новая ревизия','revision',baseRevision+'-edit');function load(){editor.value=JSON.stringify(catalog.models.find(m=>m.id===model.value),null,2);}model.onchange=load;load();function draft(){const value=JSON.parse(editor.value);const next=structuredClone(catalog);next.models[next.models.findIndex(m=>m.id===model.value)]=value;next.revision=revision.value.trim();return next;}const actions=el('div',undefined,'actions');c.append(actions);let validated=null;button(actions,'Проверить',async()=>{const next=draft(),r=await api('catalog-validate',{dataset:next});validated=JSON.stringify(next);message('Проверено: '+r.models+' моделей, '+r.curves+' строк таблиц. Можно публиковать.');});button(actions,'Опубликовать',async()=>{const next=draft();if(validated!==JSON.stringify(next))throw Error('Сначала проверьте текущие изменения');await api('catalog-publish',{dataset:next,base_revision:baseRevision});message('База опубликована');await openTab(tab);});button(actions,'Скачать JSON',async()=>download(catalog),'secondary');const importBox=card(w,'Импорт полного набора');const file=field(importBox,'JSON-файл','file','','file');file.accept='.json,application/json';let imported=null;file.onchange=async()=>{try{if(file.files[0].size>1000000)throw Error('Размер файла — не более 1 МБ');imported=JSON.parse(await file.files[0].text());const r=await api('catalog-validate',{dataset:imported});message('Импорт проверен: '+r.models+' моделей.');}catch(e){imported=null;message(e.message,true);}};button(importBox,'Опубликовать импорт',async()=>{if(!imported)throw Error('Выберите и проверьте файл');await api('catalog-publish',{dataset:imported,base_revision:baseRevision});message('Новая база опубликована');await openTab(tab);});return;}
if(tab==='prices'){await pricesView(w);return;}
if(tab==='keys'){
  const c=card(w,'Новый API-ключ');
  c.append(el('p','Для серверной интеграции. Ключ действует 90 дней и показывается только один раз. До 60 запросов в минуту.'));
  const admin=account.role==='admin';
  const users=admin?(await api('users')).users.filter(u=>u.active&&(u.role==='admin'||u.permissions.includes('api:export'))):[account];
  const owner=select(c,'Владелец','user',users.map(u=>[u.id,u.email]),account.id);
  const name=field(c,'Название','name','Сайт партнёра');
  const grants=el('div');
  const scopes=checks(grants,{'catalog:read':'Каталог','prices:read':'Цены (если разрешены владельцу)'},['catalog:read']);
  const mode=admin?select(c,'Назначение','purpose',[['export','Выгрузка каталога'],['ru','Расчёт для 1С']],'export'):null;
  const example=el('pre');
  function refreshMode(){
    const ru=mode?.value==='ru';
    grants.hidden=ru;
    if(ru&&name.value==='Сайт партнёра')name.value='Расчёт для 1С';
    if(!ru&&name.value==='Расчёт для 1С')name.value='Сайт партнёра';
    example.textContent=ru?
      'POST https://yellow-batt.ru/partner-api/v1/calculate\nCookie: __Secure-YellowCalc=ВАШ_API_КЛЮЧ\nContent-Type: application/json\nТолько с сервера 1С. Без доступа к ценам и каталогам.':
      'GET '+location.origin+'/partner-api/v1/catalog\nAuthorization: Bearer ВАШ_API_КЛЮЧ';
  }
  if(mode)mode.onchange=refreshMode;
  refreshMode();
  c.append(grants);
  button(c,'Создать ключ',async()=>{
    const r=await api('key-create',{user_id:owner.value,name:name.value,scopes:mode?.value==='ru'?['calculate:ru']:scopes()});
    secret(c,'Сохраните ключ. Повторно он не показывается.',r.token);
  });
  c.append(example);
  const d=await api('keys');
  table(w,['Название','Права','Префикс','Истекает','Статус',''],d.keys.map(k=>{
    const action=el('span'),expired=k.expires_at*1000<=Date.now();
    if(!k.revoked_at&&!expired)button(action,'Отозвать',async()=>{await api('key-revoke',{id:k.id});await openTab(tab);},'danger');
    return [k.name,JSON.parse(k.scopes).join(', '),k.prefix,new Date(k.expires_at*1000).toLocaleDateString(),k.revoked_at?'Отозван':expired?'Истёк':'Активен',action];
  }));
  return;
}
if(tab==='widgets'){const d=await api('widgets'),users=account.role==='admin'?(await api('users')).users.filter(u=>u.active&&(u.role==='admin'||u.permissions.includes('widget:embed'))):[account];const c=card(w,'Оформление калькулятора');let widgetId=null;const choose=select(c,'Сохранённый виджет','existing',[['','Новый виджет'],...d.widgets.map(x=>[x.id,x.name])],'');const owner=select(c,'Владелец','owner',users.map(u=>[u.id,u.email]),account.id);const name=field(c,'Название настройки','name','Калькулятор партнёра'),title=field(c,'Заголовок','title','Калькулятор автономии'),language=select(c,'Язык','language',[['ru','Русский'],['en','English']],'ru'),domains=field(c,'Разрешённые сайты (по одному HTTPS-адресу на строку)','origins','','textarea');domains.placeholder='https://partner.example';const colors=el('div',undefined,'row');c.append(colors);const accent=field(colors,'Акцент','accent','#f7d528','color'),background=field(colors,'Фон','background','#f5f5ef','color'),text=field(colors,'Текст','text','#202525','color'),radius=field(colors,'Скругление, px','radius',4,'number');radius.min=0;radius.max=16;const font=select(c,'Шрифт','font',[['system','Системный без засечек'],['serif','С засечками']],'system'),enabled=select(c,'Статус','active',[['true','Активен'],['false','Отключён']],'true'),modes=checks(c,{select:'1. По времени и нагрузке',profile:'2. Ступенчатый профиль',runtime:'3. Время работы батареи'},['select','profile','runtime']);const result=el('div');c.append(result);choose.onchange=()=>{const item=d.widgets.find(x=>x.id===choose.value);widgetId=item?.id||null;if(!item)return;const cfg=JSON.parse(item.config);owner.value=item.user_id;name.value=item.name;title.value=cfg.title;language.value=cfg.language;domains.value=JSON.parse(item.origins).join('\n');accent.value=cfg.accent;background.value=cfg.background;text.value=cfg.text;radius.value=cfg.radius;font.value=cfg.font;enabled.value=String(!!item.active);c.querySelectorAll('.checks input').forEach(i=>i.checked=cfg.modes.includes(i.value));};button(c,'Сохранить и показать код',async()=>{const r=await api('widget-save',{id:widgetId,user_id:owner.value,name:name.value,origins:domains.value.split('\n').map(x=>x.trim()).filter(Boolean),active:enabled.value==='true',config:{title:title.value,language:language.value,accent:accent.value,background:background.value,text:text.value,radius:Number(radius.value),font:font.value,modes:modes()}});widgetId=r.id;result.replaceChildren();const code='<iframe src="'+r.url+'" title="Battery calculator" style="width:100%;height:1000px;border:0" loading="lazy"></iframe>';result.append(el('h3','Код для сайта'),el('pre',code));const frame=el('iframe');frame.title='Предпросмотр калькулятора';frame.className='preview';frame.src=r.url;result.append(frame);message('Настройки сохранены. Ключ API в виджете не используется.');});return;}
if(tab==='audit'){const d=await api('audit');table(w,['Время','Действие','Пользователь','Объект'],d.events.map(e=>[new Date(e.created_at*1000).toLocaleString(),e.action,e.actor_id,e.target_id]));}}
function download(data){const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'})),a=el('a');a.href=url;a.download='yellow-battery-catalogue.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('login').onsubmit=e=>{e.preventDefault();busy(e.submitter,async()=>{const r=await api('login',formData(e.target));account=r.user;csrf=r.csrf;portalChange('login');e.target.reset();$('message').hidden=true;loginView();});};
$('apply').onsubmit=e=>{e.preventDefault();busy(e.submitter,async()=>{const r=await api('apply',formData(e.target));e.target.reset();message(r.message);});};
$('activate').onsubmit=e=>{e.preventDefault();busy(e.submitter,async()=>{const d=formData(e.target);if(d.password!==d.confirm)throw Error('Пароли не совпадают');const r=await api('activate',{token:activationToken,password:d.password});activationToken='';e.target.reset();showAuth();message(r.message);});};
$('logout').onclick=()=>busy($('logout'),async()=>{await api('logout',{});portalChange('logout');$('workspace').replaceChildren();account=null;csrf='';showAuth();});
(async()=>{if(activationToken){showAuth();return;}try{const r=await api('me');account=r.user;csrf=r.csrf;loginView();}catch(_){showAuth();}})();

function money(minor,currency){return new Intl.NumberFormat('ru-RU',{style:'currency',currency,currencyDisplay:'code'}).format(minor/100);}
async function pricesView(w){
 const d=await api('prices'),c=card(w,'Цены на батареи');
 c.append(el('p','Цена за 1 батарею. Валюта, дата исходного прайса и условия указаны для каждой позиции.'));
 if(d.prices.length)table(c,['Модель','Цена за шт.','Дата прайса','Условия'],d.prices.map(p=>{const a=el('a',p.model_id);a.href='/catalog/'+p.model_id.toLowerCase().replaceAll(' ','-')+'/';return[a,money(p.amount_minor,p.currency),p.price_date,p.basis];}));
 else c.append(el('p',d.message));
 if(account.role!=='admin')return;
 const saved=(await api('pricebook')).pricebook,box=card(w,'Управление прайсом');
 box.append(el('p','Текущая ревизия: '+(saved.revision||'нет')+'. Импорт заменяет весь прайс. Для отсутствующих моделей будет показано «Цена по запросу».'));
 const file=field(box,'Новый прайс (JSON)','price-file','','file');file.accept='.json,application/json';
 const method=select(box,'Формула расчёта','pricing-method',[['','Выберите формулу'],['margin','Маржа: закупочная цена / (1 − коэффициент)'],['markup','Наценка: закупочная цена × (1 + коэффициент)']],saved.pricing_method||'');
 const rate=field(box,'Коэффициент','rate',saved.rate||'','number');rate.min=0;rate.max=0.99;rate.step='0.01';
 const revision=field(box,'Новая ревизия','price-revision','');
 const preview=el('div');box.append(preview);
 let draft=null,checked=null;
 const invalidate=()=>{checked=null;publish.disabled=true;preview.replaceChildren();};
 file.onchange=async()=>{invalidate();draft=null;try{const f=file.files[0];if(!f)return;if(f.size>900000)throw Error('Размер файла — не более 900 КБ');draft=JSON.parse(await f.text());revision.value=draft.revision||'';method.value=draft.pricing_method||'';rate.value=draft.rate??'';}catch(e){message(e.message,true);}};
 [method,rate,revision].forEach(x=>x.addEventListener('input',invalidate));
 const candidate=()=>{if(!draft)throw Error('Выберите JSON-файл с закупочными ценами');return {...draft,pricing_method:method.value,rate:rate.value,revision:revision.value.trim()};};
 button(box,'Проверить и рассчитать',async()=>{invalidate();const book=candidate(),r=await api('prices-validate',{pricebook:book});checked=JSON.stringify(book);preview.append(el('h3','Проверка перед публикацией'));
 table(preview,['Модель','Закупочная цена','Цена для пользователя'],r.pricebook.entries.map(p=>[p.model_id,money(p.cost_minor,p.currency),money(p.amount_minor,p.currency)]));publish.disabled=false;message('Проверено моделей: '+r.models+'. Закупочные цены видны только администратору.');});
 const publish=button(box,'Опубликовать прайс',async()=>{const book=candidate();if(checked!==JSON.stringify(book))throw Error('Сначала проверьте текущий прайс');await api('prices-publish',{pricebook:book,base_revision:saved.revision});message('Прайс опубликован');await openTab('prices');});publish.disabled=true;
}
