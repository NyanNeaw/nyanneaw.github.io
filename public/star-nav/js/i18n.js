/* Every string the page shows, Thai first. Thai copy is neutral (no ครับ/ค่ะ). */
export const STR = {
  th: {
    tabFind: 'หาตำแหน่ง', tabHand: 'คิดเอง', tabSim: 'จำลอง',
    modeCam: 'กล้อง', modePhoto: 'รูปถ่าย', modeAngles: 'มุมดาว',
    stLoading: 'กำลังโหลดดาว', stReady: 'พร้อม', stSolving: 'กำลังหาดาว', stHolding: 'ถือนิ่ง ๆ', stDone: 'ได้ตำแหน่ง', stNoStars: 'ดาวไม่พอ',
    start: 'เริ่ม', startTip: 'เปิดกล้องหลังและเซนเซอร์ความเอียง',
    shoot: 'ถ่ายฟ้า', shootTip: 'ถือนิ่ง 3 วินาที แอปจะรวมภาพและอ่านความเอียง',
    holdStill: 'ถือนิ่ง ๆ อีก {s} วินาที', camHint: 'ชี้กล้องขึ้นฟ้าส่วนที่มืดที่สุด\nถือเครื่องแนวตั้ง',
    camDenied: 'เปิดกล้องไม่ได้', camDeniedText: 'อนุญาตกล้องใน Safari แล้วลองใหม่ หรือใช้แท็บรูปถ่าย',
    motionDenied: 'อ่านความเอียงไม่ได้', motionDeniedText: 'อนุญาต "การเคลื่อนไหวและการวางแนว" ให้ Safari แล้วลองใหม่',
    turnNext: 'หันขวา 90° แล้วถ่ายอีกครั้ง', turnLeft: 'อีก {n} ภาพ', turnedDone: 'ครบรอบแล้ว ถ่ายเพิ่มได้ถ้าอยากแม่นขึ้น',
    oneShotWarn: 'ภาพเดียวยังพลาดได้ราว 100 กม. เพราะความเอียงของเครื่องเพี้ยน หมุนแล้วถ่ายให้ครบ 4 ทิศเพื่อหักล้าง',
    noStars: 'เจอดาวไม่พอ', noStarsText: 'ชี้ไปที่ฟ้ามืดกว่านี้ ห่างไฟและพระจันทร์ หรือถือนิ่งนานขึ้น',
    youAre: 'คุณอยู่ที่', plusMinus: 'คลาดราว ± {d}', fromShots: '{n} ภาพ · {m} ดวง', newSession: 'เริ่มใหม่',
    gravFix: 'แก้ทิศแรงโน้มถ่วงแล้ว {d}', noGravFix: 'นอกพื้นที่ตารางแรงโน้มถ่วง อาจคลาดอีกราว 200 ม.',
    choosePhoto: 'เลือกรูป', photoTip: 'ใช้เลนส์ 1× รูปจากแอปกล้องของ iPhone ตรง ๆ จะมีเวลาและความเอียงติดมา',
    photoEmpty: 'เลือกรูปฟ้ากลางคืน\nจากเครื่อง',
    noTime: 'รูปนี้ไม่บอกเวลา ใส่เวลาที่ถ่ายด้านล่าง', noTilt: 'รูปนี้ไม่มีค่าความเอียง จึงบอกได้ว่าเป็นดาวอะไร แต่ยังบอกตำแหน่งไม่ได้',
    noTiltWhy: 'ตำแหน่งมาจากมุมระหว่างดาวกับทิศ "ขึ้น" ถ้าไม่รู้ว่ากล้องเอียงเท่าไร ทุกจุดบนโลกที่เห็นดาวชุดนี้ก็เป็นคำตอบได้หมด',
    tiltManual: 'ใส่ความเอียงเอง', pitch: 'ก้ม-เงย β (°)', roll: 'เอียงข้าง γ (°)', tiltTip: 'ค่า β และ γ แบบ deviceorientation ของเว็บ อ่านได้จากแอปวัดระดับ',
    photoTime: 'เวลาที่ถ่าย', tz: 'เขตเวลา (ชม.)', solvePhoto: 'หาดาว', solvedStars: 'รู้จัก {m} ดวง · ฟ้ากว้าง {fov}°',
    centreAt: 'กลางภาพ RA {ra}°, Dec {dec}°',
    anglesHint: 'วัดมุมเงยของดาวสองดวงขึ้นไป หรือดาวเหนือหนึ่งดวง', star: 'ดาว', altitude: 'มุมเงย (°)', measure: 'วัด',
    measureTip: 'เล็งขอบบนของเครื่องไปที่ดาว แล้วแตะ', addStar: 'เพิ่มดาว', workOut: 'คำนวณ',
    polarisRange: 'ละติจูดอยู่ระหว่าง {a}° ถึง {b}°', polarisNeedLon: 'ต้องมีดาวอีกหนึ่งดวงจึงหาลองจิจูดได้',
    mirror: 'อีกคำตอบหนึ่ง (กระจกเงา): {p}', when: 'เวลา', now: 'ตอนนี้',
    dest: 'ปลายทาง', destTip: 'ใส่พิกัดหรือเลือกจังหวัด', distance: 'ระยะทาง', heading: 'มุ่งหน้า', km: 'กม.',
    handTitle: 'ทำตามทีละขั้น', handExample: 'ตัวอย่าง (ข้อมูลจำลอง)', handUseLast: 'จากผลล่าสุดของคุณ', handNone: 'ยังไม่มีผลจากกล้อง ใช้ตัวอย่างไปก่อน',
    handCheck: 'ตรวจ', handOk: 'ตรง', handOff: 'ยังไม่ตรง', handGiven: 'ค่าที่แอปให้',
    handTwo: 'ดาวสองดวง', handPolaris: 'ดาวเหนือ + อีกดวง', handDest: 'ระยะและทิศ', handAnswer: 'คำตอบมือ', handVsApp: 'ห่างจากคำตอบแอป {d}',
    simBanner: 'ทุกอย่างในหน้านี้เป็นการจำลอง ไม่ใช่การวัดจริง', simTitle: 'ความแม่นที่คาดได้', simStand: 'ขาตั้ง', simHand: 'ถือมือ',
    simShots: 'จำนวนภาพ', simSecs: 'วินาทีต่อภาพ', simWander: 'ไบแอสเลื่อน (µg)', simClock: 'นาฬิกาคลาด (วินาที)', simSway: 'มือไหว (µg)',
    simGrid: 'แก้ทิศแรงโน้มถ่วง', simRun: 'เริ่มจำลอง', simRunning: 'กำลังจำลอง {a}/{b}', simMedian: 'ค่ากลาง', simResult: 'ผลจำลอง', simP90: '90% อยู่ภายใน', simTrials: '{n} รอบ',
    simEmpty: 'ตั้งค่าแล้วกดเริ่มจำลอง ผลจะเป็นกราฟการกระจายของความคลาด',
    settings: 'ตั้งค่า', pressure: 'ความดัน (hPa)', temp: 'อุณหภูมิ (°C)', dut1: 'DUT1 (วินาที)', dut1Tip: 'เว้นว่างให้ใช้ตาราง IERS ในเครื่อง (ถึง ธ.ค. 2027)',
    dut1Unknown: 'เลยตาราง IERS แล้ว ใส่ DUT1 เองจะแม่นขึ้น (คลาดได้ถึง 0.9 วินาที ≈ 400 ม.)',
    dovOn: 'แก้ทิศแรงโน้มถ่วง (ไทย)', sensorLog: 'บันทึกเซนเซอร์', sensorLogTip: 'วางเครื่องนิ่งบนโต๊ะ บันทึก แล้วส่งไฟล์ (การทดสอบ T2)',
    speedTest: 'ทดสอบความเร็ว', speedTip: 'หาดาวในฟ้าจำลอง 200 ภาพบนเครื่องนี้ (การทดสอบ T6)', speedRun: 'เริ่มทดสอบ',
    logStart: 'เริ่มบันทึก', logStop: 'หยุดและบันทึกไฟล์', sources: 'ที่มาของข้อมูล', close: 'ปิด', cancel: 'ยกเลิก', reset: 'เริ่มใหม่',
    resetQ: 'ล้างภาพที่ถ่ายไว้?', resetText: 'ภาพทั้ง {n} ภาพในรอบนี้จะหายไป', copied: 'คัดลอกแล้ว', saved: 'บันทึกแล้ว',
    offlineReady: 'ใช้ได้แบบออฟไลน์', theme: 'ธีม', lang: 'English', langTip: 'Switch to English',
    errTitle: 'มีบางอย่างผิดพลาด', errText: 'ลองอีกครั้ง ถ้ายังไม่ได้ ส่งรายละเอียดด้านล่างให้ผู้พัฒนา',
    north: 'เหนือ', east: 'ตะวันออก', south: 'ใต้', west: 'ตะวันตก',
  },
  en: {
    tabFind: 'Find me', tabHand: 'By hand', tabSim: 'Simulate',
    modeCam: 'Camera', modePhoto: 'Photo', modeAngles: 'Star angles',
    stLoading: 'Loading stars', stReady: 'Ready', stSolving: 'Finding stars', stHolding: 'Hold still', stDone: 'Found you', stNoStars: 'Too few stars',
    start: 'Start', startTip: 'Opens the back camera and the tilt sensor',
    shoot: 'Shoot the sky', shootTip: 'Hold still for 3 s; the app stacks frames and reads the tilt',
    holdStill: 'Hold still, {s} s', camHint: 'Point at the darkest part of the sky, phone upright',
    camDenied: 'The camera won’t open', camDeniedText: 'Allow the camera for Safari and try again, or use the Photo tab',
    motionDenied: 'No tilt reading', motionDeniedText: 'Allow "Motion & Orientation" for Safari and try again',
    turnNext: 'Turn right 90° and shoot again', turnLeft: '{n} more', turnedDone: 'Full turn done. More shots make it sharper',
    oneShotWarn: 'One shot can be ~100 km off: the phone’s tilt reading is off. Turn and shoot all 4 ways to cancel it',
    noStars: 'Not enough stars', noStarsText: 'Aim at darker sky, away from lights and the Moon, or hold still longer',
    youAre: 'You are here', plusMinus: 'About ± {d}', fromShots: '{n} shots · {m} stars', newSession: 'Start over',
    gravFix: 'Gravity corrected by {d}', noGravFix: 'Outside the gravity grid: may be ~200 m further off',
    choosePhoto: 'Choose photo', photoTip: 'Use the 1× lens. A photo straight from the iPhone Camera app keeps its time and tilt',
    photoEmpty: 'Pick a night-sky photo from your phone',
    noTime: 'This photo doesn’t say when it was taken. Enter the time below', noTilt: 'This photo has no tilt reading, so it names the stars but can’t place you',
    noTiltWhy: 'Your position comes from the angle between the stars and "up". Without the camera’s tilt, every place that sees these stars fits',
    tiltManual: 'Enter tilt yourself', pitch: 'Pitch β (°)', roll: 'Roll γ (°)', tiltTip: 'β and γ as in the web’s deviceorientation; a level app shows them',
    photoTime: 'Taken at', tz: 'Time zone (h)', solvePhoto: 'Find stars', solvedStars: '{m} stars named · {fov}° field',
    centreAt: 'Centre RA {ra}°, Dec {dec}°',
    anglesHint: 'Measure the altitude of two or more stars, or of Polaris alone', star: 'Star', altitude: 'Altitude (°)', measure: 'Measure',
    measureTip: 'Sight along the top edge of the phone at the star, then tap', addStar: 'Add star', workOut: 'Work it out',
    polarisRange: 'Latitude is between {a}° and {b}°', polarisNeedLon: 'One more star gives the longitude',
    mirror: 'The other (mirror) answer: {p}', when: 'Time', now: 'Now',
    dest: 'Destination', destTip: 'Type coordinates or pick a province', distance: 'Distance', heading: 'Heading', km: 'km',
    handTitle: 'Step by step', handExample: 'Example (simulated data)', handUseLast: 'From your last result', handNone: 'No camera result yet; here is an example',
    handCheck: 'Check', handOk: 'Matches', handOff: 'Not yet', handGiven: 'Given by the app',
    handTwo: 'Two stars', handPolaris: 'Polaris + one star', handDest: 'Distance and heading', handAnswer: 'Hand answer', handVsApp: '{d} from the app’s answer',
    simBanner: 'Everything on this page is simulated, not measured', simTitle: 'Expected accuracy', simStand: 'On a stand', simHand: 'Handheld',
    simShots: 'Shots', simSecs: 'Seconds per shot', simWander: 'Bias wander (µg)', simClock: 'Clock error (s)', simSway: 'Hand sway (µg)',
    simGrid: 'Gravity correction', simRun: 'Run', simRunning: 'Running {a}/{b}', simMedian: 'Median', simResult: 'Simulated result', simP90: '90% within', simTrials: '{n} runs',
    simEmpty: 'Set it up and press Run; you’ll get the spread of errors',
    settings: 'Settings', pressure: 'Pressure (hPa)', temp: 'Temperature (°C)', dut1: 'DUT1 (s)', dut1Tip: 'Leave empty to use the IERS table on the phone (to Dec 2027)',
    dut1Unknown: 'Past the IERS table: typing DUT1 helps (it can be 0.9 s ≈ 400 m off)',
    dovOn: 'Gravity correction (Thailand)', sensorLog: 'Sensor log', sensorLogTip: 'Lay the phone still on a table, record, then send the file (test T2)',
    speedTest: 'Speed test', speedTip: 'Identifies 200 simulated skies on this phone (test T6)', speedRun: 'Run test',
    logStart: 'Start recording', logStop: 'Stop and save', sources: 'Data sources', close: 'Close', cancel: 'Cancel', reset: 'Start over',
    resetQ: 'Clear the shots?', resetText: 'All {n} shots in this round will be gone', copied: 'Copied', saved: 'Saved',
    offlineReady: 'Works offline', theme: 'Theme', lang: 'ไทย', langTip: 'เปลี่ยนเป็นภาษาไทย',
    errTitle: 'Something went wrong', errText: 'Try again. If it keeps happening, send the details below',
    north: 'N', east: 'E', south: 'S', west: 'W',
  },
};
let lang = 'th';
try { lang = localStorage.getItem('starnav.lang') || 'th'; } catch (e) {}
export const getLang = () => lang;
export function setLang(l) { lang = l; try { localStorage.setItem('starnav.lang', l); } catch (e) {} applyStrings(); }
export function t(key, vars = {}) {
  let s = (STR[lang] && STR[lang][key]) ?? STR.th[key] ?? key;
  for (const [k, v] of Object.entries(vars)) s = s.replaceAll('{' + k + '}', v);
  return s;
}
export function applyStrings(root = document) {
  document.documentElement.lang = lang;
  root.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
  root.querySelectorAll('[data-tip]').forEach(el => { el.title = t(el.dataset.tip); if (!el.getAttribute('aria-label') || el.dataset.ariaFromTip) { el.setAttribute('aria-label', t(el.dataset.tip)); el.dataset.ariaFromTip = 1; } });
  root.querySelectorAll('[data-ph]').forEach(el => { el.placeholder = t(el.dataset.ph); });
  document.dispatchEvent(new Event('langchange'));
}
