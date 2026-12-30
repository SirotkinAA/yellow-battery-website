import {readFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {arrange,widths,rackSummary} from '../../ru_calculator/static/plan.js';
import {settingsFor,measure,summarize} from '../../ru_calculator/static/routes.js';
import {cableModel} from '../../ru_calculator/static/cables.js';
import {camera,lineDistance,projectCables} from '../../ru_calculator/static/cable-scene.js';
import {diagram,rackStructure,rackPreview,rackMounts,protectionView} from '../../ru_calculator/static/diagram.js';
const source=new URL('../../ru_calculator/racks.json',import.meta.url);
const cat=existsSync(source)?JSON.parse(readFileSync(source)):JSON.parse(readFileSync(new URL('reference.json',source))).racks;
const battery={size:[330,171,220],maxKg:30.385,pins:{minus:[33,135],plus:[297,135]}};
let cases=0;
for(const item of cat.racks){
  const g=item.geometry, bays=g.centers.length;
  const raw={...item,type:'rack',rows:4,cols:2*bays,count:1,rotated:false};
  if(['1974-5E-PGL 4-18','1974-5E-PGL 4-11-X2'].includes(item.id)){
    const o={...raw,blocks:[[8,8,8,8,8]]}, x2=item.id.endsWith('X2');
    const plan=measure(arrange(o,4,false,false,1),battery,10,settingsFor(battery,o));
    const {rows}=cableModel(plan,battery), before=JSON.stringify(rows);
    const summary=summarize(plan);
    assert.deepEqual(summary.groups.map(g=>[g.value,g.quantity]),[[180,25],[x2?570:360,10],[1520,4]]);
    assert.equal(summary.total,x2?16280:14180);
    assert.equal(rows.filter(r=>r.unified).length,20);
    for(const [yaw,pitch] of [[.53,.39],[-.53,.39],[0,0],[0,Math.PI/2]]){
      for(const scale of [.1,.2,.9]){
        const cam=camera(yaw,pitch),screen=p=>cam(p).slice(0,2).map(n=>n*scale);
        const projected=projectCables(rows,screen,10);
        for(const {row,points} of projected){
          assert.deepEqual(points[0],screen(row.path[0]));
          assert.deepEqual(points.at(-1),screen(row.path.at(-1)));
        }
        const legs=projected.filter(p=>p.row.kind===2);
        assert.deepEqual(legs.map(l=>l.row.id),['8','16','24','32']);
        for(const [i,{points}] of legs.entries()){
          // A click in the middle of the visible run must pick that jumper.
          const j=pitch===0?2:1;
          const click=points[j].map((v,n)=>(v+points[j+1][n])/2);
          assert(lineDistance(click,points)<1e-6);
          for(const [k,leg] of legs.entries())if(i!==k)assert(lineDistance(click,leg.points)>3);
        }
      }
    }
    assert.equal(JSON.stringify(rows),before);
    for(const mode of ['end','vertical','box']){
      const p={...plan,rackMount:mode,count:2};
      const preview=rackPreview(p);
      assert.equal(preview.count,mode==='vertical'?2:1);
      const scene=cableModel(p,battery,[],10,1);
      assert.deepEqual(scene.rows.slice(0,39).map(r=>r.path),rows.slice(0,39).map(r=>r.path));
      assert(scene.rows.slice(39).every(r=>r.schematic&&r.raw===null&&r.length===null));
      assert.equal(scene.destination[2],preview.center(mode==='vertical'?1:0)[2]);
      assert.equal(summarize(p).total,2*summary.total);
      for(const view of ['iso','top','front']){
        const svg=diagram({battery,inputs:{gap:10}},p,0,view,0);
        assert(svg.includes('data-rack-mount="'+mode+'"'));
        assert.doesNotMatch(svg,/NaN|undefined|Infinity/);
      }
      assert(protectionView(40,20,true,mode).includes(rackMounts[mode].label));
    }
  }
  const braces=[],members=[];
  rackStructure(raw,'rear',()=>{},(a,b)=>braces.push([a,b]));
  rackStructure(raw,0,(...v)=>members.push(v));
  assert.equal(braces.length,g.axes.length===4?4:2);
  assert.equal(members.filter(([,,,l,,h])=>l===g.profile&&h===40).length,5*bays);
  assert.equal(members.filter(([,,,,d])=>d===860).length,g.axes.length);
  for(const n of [1,2,3,5,7,8,11,13,16].filter(n=>n<=8*bays)){
    const o={...raw,blocks:[[n,n]]};
    for(const width of widths(o))for(const mirror of [false,true])for(const vertical of [false,true]){
      const plan=measure(arrange(o,width,vertical,mirror,1),battery,10,settingsFor(battery,o));
      assert.equal(plan.edges.length,2*n-1);
      if(bays===2){
        const left=layer=>layer.filter(c=>c.bay===0).length;
        assert.equal(left(plan.cells),n);
        for(const layer of plan.layers[0])assert(Math.abs(2*left(layer)-n)<=1);
        if(n===8)assert.equal(rackSummary(plan,0),'2 яруса по 8 АКБ, по 4 на пролёт');
        if(n===7)assert(rackSummary(plan,0).includes(mirror?'3 + 4 / 4 + 3':'4 + 3 / 3 + 4'));
      }
      // Every occupied slot follows one terminal pattern, even on odd tiers.
      const pattern=new Map();
      for(const cell of plan.cells){
        const address=[cell.row,cell.col].join('/');
        if(pattern.has(address))assert.equal(cell.angle,pattern.get(address));
        pattern.set(address,cell.angle);
      }
      if(n%2===0||bays===1){
        const layout=layer=>layer.map(c=>[c.row,c.col,c.pins]);
        assert.deepEqual(layout(plan.layers[0][0]),layout(plan.layers[0][1]));
      }
      const positions=new Set();
      for(const c of plan.cells){
        const {x,y,dx,dy}=c.box, center=g.centers[c.bay??0];
        assert(x>=center-g.clear/2&&x+dx<=center+g.clear/2);
        assert(y>=40&&y+dy<=900);
        positions.add([x,y,c.tier].join('/'));
      }
      assert.equal(positions.size,2*n);
      if(!vertical&&!mirror)for(const view of ['iso','top','front']){
        const svg=diagram({battery,inputs:{gap:10}},plan,0,view,0);
        assert.doesNotMatch(svg,/NaN|undefined|Infinity/);
        assert(svg.includes('data-frames="'+g.axes.length+'"'));
      }
      cases++;
    }
  }
}
console.log('PASS',cat.racks.length,'rack drawings and',cases,'layouts');
