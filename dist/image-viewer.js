(() => {
const iconPaths = {
  heading: '<path stroke-width="3" d="M6 4v16M18 4v16M6 12h12"/>',
  bullets: '<path d="M9 6h12M9 12h12M9 18h12"/><path stroke-width="3" d="M3 6h.01M3 12h.01M3 18h.01"/>',
  numbered: '<path d="M10 6h11M10 12h11M10 18h11M3 3h1v5M3 8h3M3 11c3-2 4 1 1 3l-1 1h3M3 18h2l-1 1c3 0 2 3-1 2"/>',
  code: '<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/>',
  color: '<path d="m6 16 6-13 6 13M8 12h8"/><path class="color-indicator" stroke-width="4" d="M4 21h16"/>',
  left: '<path d="M3 5h18M3 10h12M3 15h18M3 20h12"/>',
  center: '<path d="M3 5h18M6 10h12M3 15h18M6 20h12"/>',
  right: '<path d="M3 5h18M9 10h12M3 15h18M9 20h12"/>',
  fold: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m6 8 2 2 2-2m3 1h5M6 15h12M6 18h8"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.1 0l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7M14 11a5 5 0 0 0-7.1 0l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7"/>',
  image: '<path d="M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8M17 3h6M20 0v6M3 17l5-5 4 4 3-3 6 6"/><circle cx="8" cy="8" r="1"/>',
  brush: '<path d="m10 14 9-11 3 3-11 9M10 14c-5-2-3 5-8 6 7 3 12-2 8-6Z"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  select: '<path d="m4 3 15 9-7 1-3 7Z"/>',
  pen: '<path d="M3 17c4-12 8-13 7-7s-5 12-1 10 10-13 10-10-5 9 2 8"/>',
  text: '<path d="M4 5h16M12 5v15M8 20h8"/>',
  shapes: '<rect x="3" y="3" width="12" height="12" rx="2"/><circle cx="16" cy="16" r="6"/>',
  rect: '<rect x="3" y="5" width="18" height="14" rx="1"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="9" ry="7"/>',
  line: '<path d="m4 20 16-16"/>',
  arrow: '<path d="m4 20 16-16M9 4h11v11"/>',
  erase: '<path d="m3 14 9-10a2 2 0 0 1 3 0l6 6a2 2 0 0 1 0 3l-7 8H9Zm4-4 10 10M14 21h8"/>',
  undo: '<path d="M8 5 3 10l5 5M3 10h11a6 6 0 0 1 0 12"/>',
  redo: '<path d="m16 5 5 5-5 5m5-5H10a6 6 0 0 0 0 12"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  fit: '<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
  quote: '<path stroke-width="2.5" d="M4 4v16"/><path d="M9 7h11M9 12h11M9 17h8"/>',
  theme: '<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/>'
};
function icon(name) { return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name] || ''}</svg>`; }
function setIcon(button, name) { if (button && button.dataset.icon !== name) { button.innerHTML = icon(name); button.dataset.icon = name; } }

  const NS='http://www.w3.org/2000/svg';
  const dialog=document.createElement('dialog');dialog.id='image-viewer';
  dialog.setAttribute('aria-labelledby','image-viewer-title');
  const button=(id,label,name)=>`<button type="button" id="${id}" aria-label="${label}" data-tooltip="${label}">${icon(name)}</button>`;
  dialog.innerHTML=`<div class="viewer-header"><strong id="image-viewer-title" style="display:none">Visualizar imagem</strong><div class="viewer-controls">${button('zoom-out','Diminuir zoom','minus')}<output id="zoom-value">100%</output>${button('zoom-in','Aumentar zoom','plus')}${button('zoom-fit','Ajustar à janela','fit')}<button type="button" id="mark-toggle" aria-pressed="false">${icon('pen')}<span>Marcação</span></button></div><div class="viewer-actions">${button('image-close','Fechar imagem','close')}</div></div>
  <div class="viewer-viewport" tabindex="0" aria-label="Imagem ampliada. Use os botões para zoom e arraste para deslocar."><div class="viewer-stage"><img alt="" draggable="false"><svg class="viewer-overlay" xmlns="${NS}"></svg></div></div>
  <div class="viewer-footer"><span class="viewer-footer-spacer" aria-hidden="true"></span><button type="button" id="image-copy-link">${icon('link')}<span>Copiar link</span></button><div class="viewer-footer-actions"><button type="button" id="image-save" class="primary">Salvar</button><button type="button" id="image-cancel">Cancelar</button></div></div>
  <div id="annotation-toolbar" role="toolbar" aria-label="Ferramentas de marcação" hidden><span class="annotation-grip" aria-label="Mover barra de marcação" role="button" tabindex="0">⠿</span>${['select','pen','text','shapes'].map((name,i)=>`<button type="button" data-tool="${name}" aria-label="${['Selecionar marcação','Desenho livre','Inserir texto','Formas'][i]}" data-tooltip="${['Selecionar marcação','Desenho livre','Inserir texto','Formas'][i]}" aria-pressed="false">${icon(name)}</button>`).join('')}<label class="annotation-size"><input id="annotation-size" type="range" min="2" max="20" step="1" value="4" aria-label="Tamanho da marcação"><output id="annotation-size-value" for="annotation-size">4 px</output></label><button type="button" id="annotation-color" class="annotation-color" aria-label="Cor da marcação" data-tooltip="Cor da marcação"><span></span></button><button type="button" data-tool="erase" aria-label="Apagar marcação" data-tooltip="Apagar marcação" aria-pressed="false">${icon('erase')}</button><span class="annotation-divider"></span>${button('annotation-undo','Desfazer marcação','undo')}${button('annotation-redo','Refazer marcação','redo')}<span class="annotation-divider"></span>${button('annotation-done','Fechar marcação','close')}</div>
  <div id="annotation-text-panel" hidden><label for="annotation-text">Texto da marcação</label><input id="annotation-text" placeholder="Digite o texto"><button type="button" id="annotation-text-done">Concluir texto</button></div>
  <div id="image-pending" role="alertdialog" aria-label="Alterações não salvas" hidden><p>Salvar as marcações antes de fechar?</p><button type="button" id="pending-save" class="primary">Salvar e fechar</button><button type="button" id="pending-discard">Descartar alterações</button><button type="button" id="pending-back">Continuar editando</button></div><p id="viewer-status" role="status"></p>`;
  document.body.append(dialog);
  const $=selector=>dialog.querySelector(selector), viewport=$('.viewer-viewport'),stage=$('.viewer-stage'),photo=stage.querySelector('img'),svg=$('.viewer-overlay'),tools=$('#annotation-toolbar');
  let currentColor='#ef4444',currentSize=4,shapeType='rect';
  const shapeTrigger=$('[data-tool="shapes"]');
  const shapeMenu=document.createElement('div');shapeMenu.id='annotation-shapes';shapeMenu.className='annotation-shape-menu';shapeMenu.popover='manual';shapeMenu.setAttribute('role','menu');shapeMenu.setAttribute('aria-label','Formas');
  shapeMenu.innerHTML=Object.entries({rect:'Retângulo',ellipse:'Elipse',line:'Linha',arrow:'Seta'}).map(([type,label])=>`<button type="button" role="menuitemradio" data-shape="${type}" aria-checked="${type===shapeType}">${icon(type)}<span>${label}</span></button>`).join('');dialog.append(shapeMenu);
  shapeTrigger.setAttribute('aria-haspopup','menu');shapeTrigger.setAttribute('aria-expanded','false');shapeTrigger.setAttribute('aria-controls',shapeMenu.id);
  setIcon(shapeTrigger,shapeType);
  function closeShapes(focus=false){if(shapeMenu.matches(':popover-open'))shapeMenu.hidePopover();shapeTrigger.setAttribute('aria-expanded','false');if(focus)shapeTrigger.focus();}
  function openShapes(){
    if(shapeMenu.matches(':popover-open'))return closeShapes(true);
    colorPicker.close(false);shapeMenu.showPopover();shapeTrigger.setAttribute('aria-expanded','true');
    const anchor=shapeTrigger.getBoundingClientRect(),box=shapeMenu.getBoundingClientRect();shapeMenu.style.left=clamp(anchor.left,8,innerWidth-box.width-8)+'px';shapeMenu.style.top=(anchor.bottom+box.height+8<innerHeight?anchor.bottom+7:Math.max(8,anchor.top-box.height-7))+'px';
    shapeMenu.querySelector(`[data-shape="${shapeType}"]`).focus();
  }
  shapeMenu.querySelectorAll('[data-shape]').forEach(button=>button.onclick=()=>{
    shapeType=button.dataset.shape;shapeMenu.querySelectorAll('[data-shape]').forEach(node=>node.setAttribute('aria-checked',String(node===button)));setIcon(shapeTrigger,shapeType);setTool('shapes');closeShapes(true);
  });
  shapeMenu.onkeydown=event=>{const buttons=[...shapeMenu.querySelectorAll('button')],index=buttons.indexOf(document.activeElement);if(['ArrowDown','ArrowUp','Home','End'].includes(event.key)){event.preventDefault();buttons[event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length].focus();}};
  document.addEventListener('pointerdown',event=>{if(!shapeMenu.contains(event.target)&&!shapeTrigger.contains(event.target))closeShapes();},true);
  document.addEventListener('keydown',event=>{if(shapeMenu.matches(':popover-open')&&['Escape','Tab'].includes(event.key)){if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();}closeShapes(true);}},true);
  function sizeOf(item){return item.type==='text'?(item.fontSize??clamp(Math.round((item.size||.02)*width),2,20)):(item.strokeSize??clamp(Math.round(width/350),2,20));}
  function showSize(value){currentSize=clamp(Math.round(value),2,20);$('#annotation-size').value=currentSize;$('#annotation-size-value').value=currentSize+' px';$('#annotation-size').setAttribute('aria-valuetext',currentSize+' pixels');}
  let asset,sourceImage,originFocus,items=[],original='',history=[],index=0,selected=null,tool='select',marking=false;
  let width=1000,height=1000,base=1,zoom=1,pan={x:0,y:0},gesture=null,sequence=0,previousOverflow='';
  const copy=value=>JSON.parse(JSON.stringify(value));
  const clamp=(value,min,max)=>Math.min(max,Math.max(min,value));
  const uid=()=>`mark-${Date.now().toString(36)}-${++sequence}`;
  function el(name,attrs={}) { const node=document.createElementNS(NS,name);for(const [key,value]of Object.entries(attrs))node.setAttribute(key,String(value));return node; }
  function point(p){return [p.x*width,p.y*height];}
  function bounds(item){const points=item.points || [item.a,item.b];return {x:Math.min(...points.map(p=>p.x)),y:Math.min(...points.map(p=>p.y)),right:Math.max(...points.map(p=>p.x)),bottom:Math.max(...points.map(p=>p.y))};}
  function renderItems(target,objects,interactive=false) {
    target.replaceChildren();target.setAttribute('viewBox',`0 0 ${width} ${height}`);
    for(const item of objects){
      const group=el('g',{'data-mark-id':item.id,stroke:item.color,fill:'none','stroke-width':sizeOf(item),'stroke-linecap':'round','stroke-linejoin':'round'});
      let shape;const a=point(item.a || item.points[0]),b=point(item.b || item.points.at(-1));
      if(item.type==='pen') shape=el('path',{d:item.points.map((p,i)=>`${i?'L':'M'}${point(p).join(' ')}`).join(' ')});
      else if(item.type==='text') {
        shape=el('text',{x:a[0],y:a[1],'font-size':sizeOf(item),'font-family':'Arial, sans-serif',fill:item.color,stroke:'none'});
        const lines=item.text.split('\n');lines.forEach((line,i)=>{const span=el('tspan',{x:a[0],dy:i?sizeOf(item)*1.2:0});span.textContent=line || ' ';shape.append(span);});
      } else if(item.type==='rect') shape=el('rect',{x:Math.min(a[0],b[0]),y:Math.min(a[1],b[1]),width:Math.abs(b[0]-a[0]),height:Math.abs(b[1]-a[1])});
      else if(item.type==='ellipse') shape=el('ellipse',{cx:(a[0]+b[0])/2,cy:(a[1]+b[1])/2,rx:Math.abs(b[0]-a[0])/2,ry:Math.abs(b[1]-a[1])/2});
      else {
        shape=el('path',{d:`M${a.join(' ')} L${b.join(' ')}`});
        if(item.type==='arrow') {const angle=Math.atan2(b[1]-a[1],b[0]-a[0]),length=width*.018;shape.setAttribute('d',shape.getAttribute('d')+` M${b[0]-length*Math.cos(angle-.5)} ${b[1]-length*Math.sin(angle-.5)} L${b.join(' ')} L${b[0]-length*Math.cos(angle+.5)} ${b[1]-length*Math.sin(angle+.5)}`);}
      }
      if(interactive){
        const hit=shape.cloneNode(true);hit.setAttribute('stroke','transparent');hit.setAttribute('stroke-width',width*.02);hit.setAttribute('pointer-events','all');if(item.type==='text')hit.setAttribute('fill','transparent');group.append(hit);
        shape.setAttribute('pointer-events','none');
      }
      group.append(shape);target.append(group);
      if(interactive && item.id===selected && tool==='select') {
        let box=bounds(item);
        if(item.type==='text') { const native=shape.getBBox();box={x:native.x/width,y:native.y/height,right:(native.x+native.width)/width,bottom:(native.y+native.height)/height}; }
        const rect=el('rect',{x:box.x*width-4,y:box.y*height-4,width:(box.right-box.x)*width+8,height:(box.bottom-box.y)*height+8,stroke:'#a78bfa',fill:'none','stroke-width':2/base/zoom,'pointer-events':'none'});target.append(rect);
        const handle=el('circle',{cx:box.right*width,cy:box.bottom*height,r:6/base/zoom,fill:'#7a52ff',stroke:'white','stroke-width':1/base/zoom,'data-resize':item.id});target.append(handle);
      }
    }
  }
  function render(){renderItems(svg,items,true);$('#annotation-undo').disabled=index<=0;$('#annotation-redo').disabled=index>=history.length-1;}
  function record(){const value=JSON.stringify(items);if(history[index]!==value){history.splice(index+1);history.push(value);index=history.length-1;}render();}
  function travel(delta){flushText();const next=index+delta;if(next<0||next>=history.length)return;index=next;items=JSON.parse(history[index]);selected=null;$('#annotation-text-panel').hidden=true;render();}
  function selectedItem(){return items.find(item=>item.id===selected);}
  function select(id){flushText();selected=id;const item=selectedItem();$('#annotation-text-panel').hidden=!(item?.type==='text');if(item){showSize(sizeOf(item));currentColor=item.color;$('#annotation-color').style.setProperty('--mark-color',currentColor);if(item.type==='text')$('#annotation-text').value=item.text;}render();}
  function flushText(){const item=selectedItem();if(item?.type==='text'&&!$('#annotation-text-panel').hidden){item.text=$('#annotation-text').value || 'Texto';record();}}
  function setTool(value){closeShapes();flushText();tool=value;selected=null;eraser.hidden=true;stage.classList.toggle('erase-active',marking&&value==='erase');$('#annotation-text-panel').hidden=true;tools.querySelectorAll('[data-tool]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.tool===value)));viewport.dataset.tool=value;render();}
  function setMarking(value){flushText();marking=value;tools.hidden=!value;$('#mark-toggle').setAttribute('aria-pressed',String(value));if(!value){selected=null;$('#annotation-text-panel').hidden=true;}setTool('select');viewport.classList.toggle('marking',value);}
  function fit(reset=false){
    if(!dialog.open)return;
    base=Math.min((viewport.clientWidth-40)/width,(viewport.clientHeight-40)/height);
    if(reset){zoom=1;pan={x:0,y:0};}updateTransform();
  }
  function updateTransform(){
    const w=width*base*zoom,h=height*base*zoom;
    pan.x=clamp(pan.x,-Math.max(w/2,viewport.clientWidth/2),Math.max(w/2,viewport.clientWidth/2));pan.y=clamp(pan.y,-Math.max(h/2,viewport.clientHeight/2),Math.max(h/2,viewport.clientHeight/2));
    stage.style.width=width+'px';stage.style.height=height+'px';stage.style.transform=`translate(-50%,-50%) translate(${pan.x}px,${pan.y}px) scale(${base*zoom})`;
    $('#zoom-value').value=Math.round(zoom*100)+'%';$('#zoom-out').disabled=zoom<=.25;$('#zoom-in').disabled=zoom>=8;render();
  }
  function changeZoom(factor){zoom=clamp(zoom*factor,.25,8);updateTransform();}
  function position(event){const rect=svg.getBoundingClientRect();return{x:clamp((event.clientX-rect.left)/rect.width,0,1),y:clamp((event.clientY-rect.top)/rect.height,0,1)};}
  const eraser=document.createElement('div');eraser.className='eraser-cursor';eraser.hidden=true;eraser.setAttribute('aria-hidden','true');
  eraser.innerHTML='<svg viewBox="0 0 32 32"><path class="eraser-body" d="M6 22 21 4a3 3 0 0 1 4 0l5 5a3 3 0 0 1 0 4L18 28h-6Z"/><path class="eraser-tip" d="m6 22 6-7 12 6-6 7h-6Z"/></svg>';dialog.append(eraser);
  const glyphCache=new Map();
  function hitMark(event){
    const matrix=svg.getScreenCTM();if(!matrix)return null;
    const p=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
    if(p.x<0||p.y<0||p.x>width||p.y>height)return null;
    const groups=[...svg.querySelectorAll('[data-mark-id]')].reverse();
    for(const group of groups){
      const shape=group.lastElementChild,item=items.find(item=>item.id===group.dataset.markId);if(!item)continue;
      if(item.type!=='text'){if(shape.isPointInStroke(p))return item.id;continue;}
      const box=shape.getBBox(),x=Math.floor(p.x-box.x+2),y=Math.floor(p.y-box.y+2);
      if(x<0||y<0||x>=box.width+4||y>=box.height+4)continue;
      const key=JSON.stringify([item.text,sizeOf(item),width]);let cached=glyphCache.get(item.id);
      if(cached?.key!==key){
        const canvas=document.createElement('canvas');canvas.width=Math.ceil(box.width)+4;canvas.height=Math.ceil(box.height)+4;
        const context=canvas.getContext('2d',{willReadFrequently:true});context.font=`${sizeOf(item)}px Arial`;context.fillStyle='#000';
        item.text.split('\n').forEach((line,i)=>context.fillText(line,item.a.x*width-box.x+2,item.a.y*height-box.y+2+i*sizeOf(item)*1.2));
        cached={key,context};glyphCache.set(item.id,cached);
      }
      if(x<cached.context.canvas.width&&y<cached.context.canvas.height&&cached.context.getImageData(x,y,1,1).data[3]>16)return item.id;
    }
    return null;
  }
  function updateEraser(event){
    const rect=svg.getBoundingClientRect(),inside=event.clientX>=rect.left&&event.clientX<=rect.right&&event.clientY>=rect.top&&event.clientY<=rect.bottom;
    const visible=marking&&tool==='erase'&&inside&&event.pointerType!=='touch';
    eraser.hidden=!visible;stage.classList.toggle('erase-active',marking&&tool==='erase');
    if(!visible)return;
    eraser.style.left=event.clientX+'px';eraser.style.top=event.clientY+'px';eraser.classList.toggle('over-mark',Boolean(hitMark(event)));
  }
  viewport.addEventListener('pointerleave',()=>{eraser.hidden=true;});
  function erase(id){if(id){items=items.filter(item=>item.id!==id);selected=null;render();}}
  viewport.addEventListener('pointerdown',event=>{
    if(!asset||saving||event.button!==0&&event.button!==1)return;
    event.preventDefault();flushText();viewport.focus();viewport.setPointerCapture(event.pointerId);
    const p=position(event),id=event.target.closest('[data-mark-id]')?.dataset.markId,resize=event.target.closest('[data-resize]')?.dataset.resize;
    if(!marking||event.button===1||event.altKey){gesture={kind:'pan',x:event.clientX,y:event.clientY,pan:{...pan}};return;}
    if(tool==='erase'){erase(hitMark(event));gesture={kind:'erase'};updateEraser(event);return;}
    if(tool==='select'){
      if(resize){gesture={kind:'resize',item:copy(selectedItem()),start:p};return;}
      select(id||null);
      if(id)gesture={kind:'move',item:copy(selectedItem()),start:p};else gesture={kind:'pan',x:event.clientX,y:event.clientY,pan:{...pan}};return;
    }
    const rect=svg.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)return;
    const item={id:uid(),type:tool==='shapes'?shapeType:tool,color:currentColor,strokeSize:currentSize,a:p,b:{...p}};
    if(tool==='pen')item.points=[p,{x:p.x+.0001,y:p.y+.0001}];
    if(tool==='text'){item.text='Texto';item.fontSize=currentSize;item.b={x:clamp(p.x+.12,0,1),y:clamp(p.y+.04,0,1)};items.push(item);selected=item.id;record();setTool('select');select(item.id);$('#annotation-text').focus();$('#annotation-text').select();return;}
    items.push(item);selected=item.id;gesture={kind:'draw',id:item.id};render();
  });
  viewport.addEventListener('pointermove',event=>{
    updateEraser(event);
    if(!gesture)return;const p=position(event);
    if(gesture.kind==='pan'){pan={x:gesture.pan.x+event.clientX-gesture.x,y:gesture.pan.y+event.clientY-gesture.y};updateTransform();return;}
    if(gesture.kind==='erase'){erase(hitMark(event));updateEraser(event);return;}
    const item=selectedItem();if(!item)return;
    if(gesture.kind==='draw'){if(item.type==='pen')item.points.push(p);else item.b=p;}
    if(gesture.kind==='move'){
      const original=gesture.item,box=bounds(original),dx=clamp(p.x-gesture.start.x,-box.x,1-box.right),dy=clamp(p.y-gesture.start.y,-box.y,1-box.bottom);
      if(item.points)item.points=original.points.map(point=>({x:point.x+dx,y:point.y+dy}));
      else{item.a={x:original.a.x+dx,y:original.a.y+dy};item.b={x:original.b.x+dx,y:original.b.y+dy};}
    }
    if(gesture.kind==='resize'){
      const original=gesture.item,box=bounds(original),sx=Math.max(.05,(p.x-box.x)/Math.max(.001,box.right-box.x)),sy=Math.max(.05,(p.y-box.y)/Math.max(.001,box.bottom-box.y));
      const scale=point=>({x:clamp(box.x+(point.x-box.x)*sx,0,1),y:clamp(box.y+(point.y-box.y)*sy,0,1)});
      if(item.points)item.points=original.points.map(scale);else{item.a=scale(original.a);item.b=scale(original.b);if(item.type==='text'){item.fontSize=clamp(Math.round(sizeOf(original)*Math.max(sx,sy)),2,20);showSize(item.fontSize);}}
    }
    render();
  });
  function finishGesture(){if(!gesture)return;const changed=gesture.kind!=='pan';gesture=null;if(changed)record();}
  viewport.addEventListener('pointerup',finishGesture);viewport.addEventListener('pointercancel',finishGesture);
  viewport.addEventListener('wheel',event=>{event.preventDefault();changeZoom(event.deltaY<0?1.1:1/1.1);}, {passive:false});
  tools.querySelectorAll('[data-tool]').forEach(button=>button.onclick=()=>button.dataset.tool==='shapes'?openShapes():setTool(button.dataset.tool));
  $('#annotation-size').oninput=()=>{showSize(Number($('#annotation-size').value));const item=selectedItem();if(item){if(item.type==='text')item.fontSize=currentSize;else item.strokeSize=currentSize;render();}};
  $('#annotation-size').onchange=()=>record();
  $('#annotation-color').onclick=()=>{
    flushText();
    colorPicker.open($('#annotation-color'),currentColor,color=>{
      currentColor=color;$('#annotation-color').style.setProperty('--mark-color',color);
      const item=selectedItem();if(item){item.color=color;record();}
    });
  };
  $('#annotation-text').addEventListener('input',()=>{const item=selectedItem();if(item){item.text=$('#annotation-text').value;render();}});
  $('#annotation-text').addEventListener('change',flushText);
  $('#annotation-text-done').onclick=()=>{flushText();$('#annotation-text-panel').hidden=true;viewport.focus();};

  $('#annotation-undo').onclick=()=>travel(-1);$('#annotation-redo').onclick=()=>travel(1);
  $('#annotation-done').onclick=()=>setMarking(false);$('#mark-toggle').onclick=()=>setMarking(!marking);
  $('#zoom-in').onclick=()=>changeZoom(1.25);$('#zoom-out').onclick=()=>changeZoom(1/1.25);$('#zoom-fit').onclick=()=>fit(true);
  const grip=$('.annotation-grip');let gripStart;
  grip.onpointerdown=event=>{event.preventDefault();grip.setPointerCapture(event.pointerId);const box=tools.getBoundingClientRect(),parent=dialog.getBoundingClientRect();gripStart={x:event.clientX,y:event.clientY,left:box.left-parent.left,top:box.top-parent.top};tools.style.transform='none';};
  grip.onpointermove=event=>{if(!gripStart)return;tools.style.left=clamp(gripStart.left+event.clientX-gripStart.x,0,Math.max(0,dialog.clientWidth-tools.offsetWidth))+'px';tools.style.top=clamp(gripStart.top+event.clientY-gripStart.y,60,Math.max(60,dialog.clientHeight-tools.offsetHeight))+'px';tools.style.bottom='auto';};
  grip.onpointerup=grip.onpointercancel=()=>gripStart=null;
  grip.onkeydown=event=>{if(!event.key.startsWith('Arrow'))return;event.preventDefault();const box=tools.getBoundingClientRect(),parent=dialog.getBoundingClientRect();tools.style.transform='none';tools.style.left=clamp(box.left-parent.left+(event.key==='ArrowRight'?10:event.key==='ArrowLeft'?-10:0),0,Math.max(0,dialog.clientWidth-tools.offsetWidth))+'px';tools.style.top=clamp(box.top-parent.top+(event.key==='ArrowDown'?10:event.key==='ArrowUp'?-10:0),60,Math.max(60,dialog.clientHeight-tools.offsetHeight))+'px';tools.style.bottom='auto';};
  function close(){eraser.hidden=true;glyphCache.clear();closeShapes();colorPicker.close(false);gripStart=null;gesture=null;dialog.close();document.body.style.overflow=previousOverflow;originFocus?.focus();asset=null;}
  function requestClose(){if(saving)return;finishGesture();flushText();if(JSON.stringify(items)!==original){$('#image-pending').hidden=false;$('#pending-save').focus();}else close();}
  let saving=false,opening=false;
  async function apply(){
    if(saving||!asset)return;
    finishGesture();flushText();
    const annotations={version:2,width,height,items:copy(items)};
    const buttons=[...dialog.querySelectorAll('button')].map(button=>[button,button.disabled]);
    saving=true;buttons.forEach(([button])=>button.disabled=true);viewport.style.pointerEvents='none';
    $('#viewer-status').textContent='Salvando imagem…';
    try {
      const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
      const context=canvas.getContext('2d');if(!context)throw new Error('Não foi possível preparar a imagem.');
      context.drawImage(sourceImage,0,0,width,height);
      if(annotations.items.length){
        const overlay=el('svg',{xmlns:NS,width,height});renderItems(overlay,annotations.items);
        const overlayURL=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(overlay)],{type:'image/svg+xml'}));
        try{const image=new Image();image.src=overlayURL;await image.decode();context.drawImage(image,0,0,width,height);}
        finally{URL.revokeObjectURL(overlayURL);}
      }
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(new Error('Não foi possível gerar a imagem.')),'image/png'));
      await asset.onSave({blob,annotations});close();
    }catch(error){$('#viewer-status').textContent=error.message||'Não foi possível salvar a imagem. Tente novamente.';}
    finally{saving=false;buttons.forEach(([button,disabled])=>button.disabled=disabled);viewport.style.pointerEvents='';}
  }
  $('#image-save').onclick=apply;$('#image-close').onclick=requestClose;$('#image-cancel').onclick=requestClose;
  $('#image-copy-link').onclick=async()=>{
    if(!sourceImage)return;
    try{await navigator.clipboard.writeText(sourceImage.src);$('#viewer-status').textContent='Link copiado para a área de transferência.';}
    catch{$('#viewer-status').textContent='Não foi possível copiar o link. Copie pela barra de endereço.';}
  };
  $('#pending-save').onclick=apply;$('#pending-discard').onclick=close;$('#pending-back').onclick=()=>{$('#image-pending').hidden=true;$('#image-close').focus();};
  dialog.addEventListener('click', event => {
    // Se o clique for direto no backdrop do dialog (fora do conteúdo)
    const rect = dialog.getBoundingClientRect();
    const isInDialog = (
      event.clientX >= rect.left &&
      event.clientX <= rect.right &&
      event.clientY >= rect.top &&
      event.clientY <= rect.bottom
    );
    if (!isInDialog || event.target === dialog) {
      requestClose();
    }
  });
  dialog.addEventListener('cancel',event=>{event.preventDefault();if(!$('#image-pending').hidden){$('#image-pending').hidden=true;return;}requestClose();});
  dialog.addEventListener('keydown',event=>{
    if(event.target.matches('input,textarea,select'))return;
    if((event.ctrlKey||event.metaKey)&&['z','y'].includes(event.key.toLowerCase())){event.preventDefault();travel(event.key.toLowerCase()==='y'||event.shiftKey?1:-1);}
    if(['Delete','Backspace'].includes(event.key)&&selected){event.preventDefault();erase(selected);record();}
  });
  new ResizeObserver(()=>fit()).observe(viewport);
  window.addEventListener('resize',()=>{closeShapes();gripStart=null;tools.removeAttribute('style');fit();});
  window.chatImageEditor=Object.freeze({async open(value){
    if(dialog.open||opening)return;
    opening=true;
    try{
      const image = new Image();
      await new Promise(resolve => {
        image.onload = () => resolve();
        image.onerror = () => resolve();
        image.src = value.src;
      });
      asset=value;sourceImage=image;originFocus=document.activeElement;
      const saved=value.annotations;items=Array.isArray(saved?.items)?copy(saved.items):[];
      width = image.naturalWidth || 800;
      height = image.naturalHeight || 600;
      items.forEach(item=>{if(item.type==='text')item.fontSize=sizeOf(item);else item.strokeSize=sizeOf(item);});
      original=JSON.stringify(items);history=[original];index=0;selected=null;gesture=null;
      $('#image-pending').hidden=true;$('#viewer-status').textContent='';
      $('#image-viewer-title').textContent=value.name||'Visualizar imagem';
      photo.src=image.src;photo.alt=value.name||'';
      previousOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
      const readOnly = value.readOnly === true;
      dialog.classList.toggle('viewer-readonly', readOnly);
      $('#mark-toggle').hidden = readOnly;
      $('#image-save').hidden = readOnly;
      $('#image-cancel').hidden = readOnly;
      dialog.showModal();setMarking(false);tools.removeAttribute('style');fit(true);$('#image-close').focus();
    }catch{document.dispatchEvent(new CustomEvent('chat:image-error'));}
    finally{opening=false;}
  }});
})();
