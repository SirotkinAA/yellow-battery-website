import {readFileSync,existsSync} from 'node:fs';
import assert from 'node:assert/strict';
import {arrange,widths,rackSummary} from '../../ru_calculator/static/plan.js';
import {settingsFor,measure} from '../../ru_calculator/static/routes.js';
import {diagram,rackStructure} from '../../ru_calculator/static/diagram.js';
const source=new URL('../../ru_calculator/racks.json',import.meta.url);
const cat=existsSync(source)?JSON.parse(readFileSync(source)):JSON.parse(readFileSync(new URL('reference.json',source))).racks;
const battery={size:[330,171,220],maxKg:30.385,pins:{minus:[33,135],plus:[297,135]}};
let cases=0;
for(const item of cat.racks){
  const g=item.geometry, bays=g.centers.length;
  const raw={...item,type:'rack',rows:4,cols:2*bays,count:1,rotated:false};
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
