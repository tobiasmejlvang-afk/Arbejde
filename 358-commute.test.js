// Fictitious entries only. Expected currency values use 1/1000 øre.
// External examples and rate references are documented in BEFORDRING.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  years, tariff, metres, daily, wholeKroner, targetDays, defaults, readOptions, calculateCommute
} from './commute.js';

const work = (date, overrides={}) => ({
  type:'work', date, jobId:'example', start:'06:00', end:'14:00', ...overrides
});
const options = (overrides={}) => ({
  version:1, out:'30', back:'', special:false, exceptions:{}, targets:{}, ...overrides
});
const year2026 = (entries, changes, forecast=false) =>
  calculateCommute(entries, 2026, '2026-12-30', options(changes), forecast);

// Independently tabulated 160 km/day: 96 ordinary km + 40 long km, or 136 at the area rate.
for (const [year, normal, long, area, ordinaryAmount, areaAmount] of [
  [2025, 223, 112, 247, 25_888_000, 33_592_000],
  [2026, 317, 159, 351, 36_792_000, 47_736_000],
  [2027, 244, 122, 270, 28_304_000, 36_720_000]
]) {
  for (const special of [false,true]) {
    test('160 km in '+year+(special?' · eligible residence':' · ordinary rates'), () => {
      const expected = special ? [area,area] : [normal,long];
      assert.deepEqual(tariff(year,special), expected);
      const entries = [work(year+'-01-01'),work(year+'-12-31')];
      const result = calculateCommute(entries,year,year+'-12-31',options({out:'80', special}));
      assert.deepEqual(result.bands, expected);
      assert.equal(result.work, 2);
      assert.equal(result.amount, 2 * (special ? areaAmount : ordinaryAmount));
    });
  }
}

test('Undocumented years preserve the work count and never inherit a rate or a copyable result', () => {
  assert.deepEqual(years,[2025,2026,2027]);
  for (const year of [2024,2028]) {
    assert.equal(tariff(year,true),null);
    const date=year+'-02-29';
    const result=calculateCommute([work(date)],year,date,options());
    assert.equal(result.work,1);
    assert.equal(result.months[1].length,29);
    assert.equal(result.base,null);
    assert.equal(result.ready,false);
    assert.equal(result.copy,'');
  }
});

for (const [total, middle, high, amount] of [
  [0,0,0,0],
  [23_999,0,0,0],
  [24_000,0,0,0],
  [24_001,1,0,317],
  [25_000,1_000,0,317_000],
  [119_999,95_999,0,30_431_683],
  [120_000,96_000,0,30_432_000],
  [120_001,96_000,1,30_432_159],
  [121_000,96_000,1_000,30_591_000]
]) {
  test('2026 daily distance boundary at '+total+' metres', () => {
    assert.deepEqual(daily(total,[317,159]),{total,middle,high,amount});
  });
}

test('Distances accept Danish and international decimal separators, preserving whole metres', () => {
  for (const [km,m] of [[' 0,001 ',1],['0.1',100],['12,07',12070],['12.7',12700],
    ['12.003',12003],['12',12000],['9999,999',9999999]]) assert.equal(metres(km),m);
});
test('Reject empty, malformed, zero, signed and excessively precise or large distances', () => {
  for (const invalid of ['',null,undefined,NaN,Infinity,' ',0,'0,000','-1','+1','1e2',
    '0x10','1.2,3','3,','2 000','24 km','9999.9999','10000','<input>']) {
    assert.equal(metres(invalid),null,String(invalid));
  }
  for (const invalid of [-1,24000.5,NaN,Infinity,null,undefined,'24000',20_000_000]) {
    assert.equal(daily(invalid,[317,159]),null);
  }
  assert.equal(daily(125000,null),null);
});
test('Whole kroner omit fractional kroner only on the final sum', () => {
  for (const [amount,kr] of [[0,0],[49_999,0],[50_000,0],[99_999,0],[100_000,1],
    [199_999,1],[1_783_152_000,17831]]) assert.equal(wholeKroner(amount),kr);
});

test('SKAT 2027 example: 203 return journeys of 60 km give 17,831.52 before copying', () => {
  const targets={1:'20',2:'20',3:'20',4:'20',5:'20',6:'20',7:'20',8:'20',9:'20',10:'23'};
  const result=calculateCommute([],2027,'2026-12-30',options({targets}),true);
  assert.equal(result.work,0);
  assert.equal(result.trips,0);
  assert.equal(result.extra,203);
  assert.equal(result.distance,12_180_000);
  assert.equal(result.base.amount,8_784_000);
  assert.equal(result.amount,1_783_152_000);
  assert.equal(result.copy,'17831');
});
test('SKAT 2025 example: 258 km, distance part only, without bridge charges', () => {
  const result=calculateCommute([work('2025-04-04')],2025,'2026-12-30',options({out:'129'}));
  assert.equal(result.amount,36_864_000); // 214.08 + 154.56
  assert.equal(result.copy,'368');
});
test('Sum legs before applying a single daily allowance and aggregate fractions over dates', () => {
  const entries = [work('2026-01-31'),work('2026-02-01')];
  const result=year2026(entries,{out:'11,901',back:'12.299'});
  assert.equal(result.base.total,24_200);
  assert.equal(result.distance,48_400);
  assert.equal(result.months[0].amount,63_400);
  assert.equal(result.months[1].amount,63_400);
  assert.equal(result.amount,126_800);
  assert.equal(result.copy,'1');
});
test('A zero deduction is distinguishable from no trips or missing information', () => {
  const workday=work('2026-03-08');
  assert.equal(year2026([workday],{out:'12'}).copy,'0');
  assert.equal(year2026([]).copy,'');
  for (const changes of [{out:''},{out:'bad'},{back:'-1'},{out:'',back:'20'}]) {
    const result=year2026([workday],changes);
    assert.equal(result.work,1);
    assert.equal(result.trips,1);
    assert.equal(result.ready,false);
    assert.equal(result.copy,'');
  }
});

test('Count only registered work through today, including weekends, in actual start-date order', () => {
  const entries=[
    work('2026-12-31'),work('2026-12-30'),work('2027-01-01'),null,undefined,{},
    work('2026-12-20',{normalDate:'2026-12-21',start:'23:00',end:'12:00'}),
    work('2026-12-19'),work('2025-12-31',{normalDate:'2026-01-01'}),work('2026-01-01'),
    ...['2026-02-29','2026-04-31','2026-00-01','2026-13-09','2026-1-2','2026-05-01T10:00:00Z',42].map(d=>work(d)),
    ...['off','sick','vacation','holiday','plan','timer','unknown'].map(type=>work('2026-03-03',{type}))
  ];
  const result=year2026(entries);
  assert.equal(result.work,4);
  assert.equal(result.trips,4);
  assert.equal(result.distance,240_000);
  assert.equal(result.months.length,12);
  assert.deepEqual(result.months.map(m=>m.trips),[1,0,0,0,0,0,0,0,0,0,0,3]);
  assert.deepEqual(result.months[11].days.map(d=>d.date),['2026-12-19','2026-12-20','2026-12-30']);
});
test('Two shifts even at different jobs on one date use one commute and one threshold', () => {
  const date='2026-12-19';
  const entries=[work(date), work(date,{jobId:'second',start:'16:00',end:'20:00'})];
  const result=year2026(entries);
  assert.equal(result.work,1);
  assert.equal(result.trips,1);
  assert.equal(result.multiple,1);
  assert.equal(result.months[11].days[0].shifts.length,2);
  assert.equal(result.amount,11_412_000);
  const corrected=year2026(entries,{exceptions:{[date]:{skip:false,km:'120'}}});
  assert.equal(corrected.multiple,0);
  assert.equal(corrected.distance,120_000);
  assert.equal(corrected.amount,30_432_000);
  const skipped=year2026(entries,{exceptions:{[date]:{skip:true,km:'120'}}});
  assert.equal(skipped.multiple,0);
  assert.equal(skipped.work,1);
  assert.equal(skipped.trips,0);
  assert.equal(skipped.amount,0);
  assert.equal(skipped.copy,'');
});
test('Registration, editing, movement between years and deletion rebuild the count from scratch', () => {
  const entries=[work('2026-03-02')];
  const count=()=>year2026(entries).work;
  assert.equal(count(),1);
  entries.push(work('2026-03-03'));
  assert.equal(count(),2);
  entries[0].date='2026-03-03';
  assert.equal(count(),1);
  entries[0].date='2025-12-31';
  entries[1].type='off';
  assert.equal(count(),0);
  entries[1].type='work';
  assert.equal(count(),1);
  entries.pop();
  assert.equal(count(),0);
});
test('Corrections affect commuting only, ignore orphan corrections and never mutate source data', () => {
  const entries=[work('2026-03-20'),work('2026-03-01'),work('2026-03-27')];
  const changes={out:'30',back:'20',exceptions:{
    '2026-03-20':{skip:false,km:'130'},
    '2026-03-27':{skip:true,km:'100'},
    '2026-03-31':{skip:false,km:'200'}
  }};
  const before=structuredClone({entries,changes});
  const result=year2026(entries,changes);
  assert.equal(result.work,3);
  assert.equal(result.trips,2);
  assert.equal(result.distance,180_000);
  assert.equal(result.amount,40_264_000); // 82.42 + 320.22
  assert.equal(result.months[2].days.length,3);
  assert.deepEqual({entries,changes},before);
});
test('A day-specific distance can cover a missing route but cannot mask other unknown distances', () => {
  const entries=[work('2026-01-02')];
  const changes={out:'',exceptions:{'2026-01-02':{skip:false,km:'50'}}};
  assert.equal(year2026(entries,changes).copy,'82');
  entries.push(work('2026-01-03'));
  assert.equal(year2026(entries,changes).copy,'');
  changes.exceptions['2026-01-03']={skip:true,km:''};
  assert.equal(year2026(entries,changes).copy,'82');
  changes.exceptions['2026-01-02'].km='-2';
  assert.equal(year2026(entries,changes).ready,false);
});

test('Forecast fills monthly targets without reducing recorded trips or double-counting corrections', () => {
  const entries=[work('2026-03-01'),work('2026-03-20'),work('2026-04-01')];
  const changes={out:'30',back:'20',exceptions:{'2026-03-20':{skip:false,km:'130'}},
    targets:{3:'4',4:'0',5:'1'}};
  const real=year2026(entries,changes);
  assert.equal(real.extra,0);
  assert.equal(real.amount,48_506_000);
  const estimate=year2026(entries,changes,true);
  assert.equal(estimate.work,3);
  assert.equal(estimate.trips,3);
  assert.equal(estimate.extra,3);
  assert.deepEqual(estimate.months.map(m=>m.extra),[0,0,2,0,1,0,0,0,0,0,0,0]);
  assert.equal(estimate.distance,380_000);
  assert.equal(estimate.amount,73_232_000);
  assert.equal(estimate.copy,'732');
  entries.push(work('2026-03-22'));
  const updated=year2026(entries,changes,true);
  assert.equal(updated.extra,2);
  assert.equal(updated.work,4);
  assert.equal(updated.amount,73_232_000);
});
test('Forecast cannot reintroduce an explicitly excluded date in a full month', () => {
  const entries=[work('2026-02-01'),work('2026-02-02')];
  const result=year2026(entries,{targets:{2:'28'},exceptions:{'2026-02-02':{skip:true,km:''}}},true);
  assert.equal(result.trips,1);
  assert.equal(result.extra,26);
  assert.equal(result.distance,1_620_000);
});
test('Target day limits follow actual month lengths, including leap years', () => {
  assert.equal(targetDays('0',2026,1),0);
  assert.equal(targetDays('31',2026,1),31);
  assert.equal(targetDays('31',2026,4),null);
  assert.equal(targetDays('28',2026,2),28);
  assert.equal(targetDays('29',2026,2),null);
  assert.equal(targetDays('29',2028,2),29);
  assert.equal(targetDays('30',2028,2),null);
  for (const input of ['','-1','3.5','4,5','1e1',' 20','001','99',null,undefined]) {
    assert.equal(targetDays(input,2026,1),null);
  }
});
test('Incomplete forecast cannot be copied and never spoils the actual calculation', () => {
  const entries=[work('2026-02-14')];
  assert.equal(year2026(entries,{targets:{2:'29'}},true).copy,'');
  assert.equal(year2026(entries,{targets:{2:'29'}}).copy,'114');
  assert.equal(year2026([],{targets:{1:'4'},out:''},true).copy,'');
});

test('Local settings round-trip preserves custom distances, skipped dates and forecast by year', () => {
  const cfg=options({out:'17,005',back:'18.5',special:true,exceptions:{
    '2026-11-18':{skip:false,km:'94,045'},'2026-11-19':{skip:true,km:''}
  },targets:{1:'0',2:'28',12:'20'}});
  const raw=JSON.stringify(cfg);
  assert.deepEqual(readOptions(raw,2026),cfg);
  assert.throws(()=>readOptions(raw,2027));
  const empty=readOptions(null,2026);
  assert.deepEqual(empty,{version:1,out:'',back:'',special:false,exceptions:{},targets:{}});
  empty.exceptions.test=true;
  empty.targets[1]='29';
  assert.deepEqual(readOptions(null,2026),defaults());
  assert.deepEqual(defaults().exceptions,{});
  assert.deepEqual(defaults().targets,{});
});
test('Malformed, foreign or extended local settings are rejected, including private address fields', () => {
  for (const raw of ['','{','null','false','[]','{}','{"__proto__":{}}']) assert.throws(()=>readOptions(raw,2026));
  for (const changes of [
    {version:2},{version:'1'},{special:'false'},{home:'example'},{workAddress:'example'},
    {out:10},{out:'0'},{back:undefined},{back:'1.2345'},{exceptions:null},{exceptions:[]},
    {exceptions:{'2026-02-29':{skip:true,km:''}}},{exceptions:{'2026-03-04':{skip:1,km:''}}},
    {exceptions:{'2026-03-04':{skip:true,km:'oops'}}},{exceptions:{'2026-03-04':{skip:false,km:'',unknown:1}}},
    {targets:[]},{targets:{0:'5'}},{targets:{13:'1'}},{targets:{'03':'1'}},{targets:{3:12}},
    {targets:{2:'29'}},{targets:{4:'31'}},{targets:{1:'-1'}}
  ]) {
    assert.throws(()=>readOptions(JSON.stringify(options(changes)),2026),/Ugyldige/);
  }
});
