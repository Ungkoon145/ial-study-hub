/* IAL Revise: admissions-test booking deadlines for Uni prep (2028 entry).
   k = id, t = tests it applies to (ids from UNI_TESTS in index.html), d = deadline (YYYY-MM-DD),
   ok:1 = published by the organiser; without ok it is the usual date, based on the 2026-27 cycle (n explains).
   e = event [English, Thai]. Updated by hand or by tools/check_uni_dates.py (GitHub Actions, weekly). */
const UNI_REG = [
  { k:'sat-mar', t:['sat'], d:'2027-02-19', ok:1, e:['SAT: register for the 6 March test', 'SAT: สมัครสอบรอบ 6 มีนาคม'] },
  { k:'sat-may', t:['sat'], d:'2027-04-16', ok:1, e:['SAT: register for the 1 May test', 'SAT: สมัครสอบรอบ 1 พฤษภาคม'] },
  { k:'ucatanz', t:['ucatanz'], d:'2027-05-14', ok:1, e:['UCAT ANZ: bookings close', 'UCAT ANZ: ปิดจองสอบ'] },
  { k:'sat-jun', t:['sat'], d:'2027-05-21', ok:1, e:['SAT: register for the 5 June test', 'SAT: สมัครสอบรอบ 5 มิถุนายน'] },
  { k:'ucat', t:['ucat'], d:'2027-09-15', e:['UCAT: booking closes', 'UCAT: ปิดจองสอบ'], n:['It closed on 16 September in 2026. UCAT publishes the 2027 dates by February 2027.', 'ปี 2026 ปิดวันที่ 16 กันยายน UCAT จะประกาศวันปี 2027 ภายในกุมภาพันธ์ 2027'] },
  { k:'lnat-ox', t:['lnat'], d:'2027-09-15', e:['LNAT: book to sit before the 15 October deadline (Oxford and Cambridge)', 'LNAT: จองสอบให้ทันกำหนด 15 ตุลาคม (Oxford และ Cambridge)'], n:['Oxford and Cambridge ask you to register by 15 September each year.', 'Oxford และ Cambridge ให้ลงทะเบียนภายใน 15 กันยายนทุกปี'] },
  { k:'uat-oct', t:['tmua','esat','tara'], d:'2027-09-27', e:['TMUA, ESAT and TARA: booking closes for the October sitting', 'TMUA, ESAT และ TARA: ปิดจองสอบรอบตุลาคม'], n:['Oxford and Cambridge applicants must sit in October. It closed on 28 September in 2026.', 'ผู้สมัคร Oxford และ Cambridge ต้องสอบรอบตุลาคม ปี 2026 ปิดวันที่ 28 กันยายน'] },
  { k:'uat-jan', t:['tmua','esat','tara'], d:'2027-12-20', e:['TMUA, ESAT and TARA: booking closes for the January sitting', 'TMUA, ESAT และ TARA: ปิดจองสอบรอบมกราคม'], n:['For other universities if you didn’t sit in October. It closed on 21 December in 2026.', 'สำหรับมหาวิทยาลัยอื่นถ้าไม่ได้สอบรอบตุลาคม ปี 2026 ปิดวันที่ 21 ธันวาคม'] },
  { k:'lnat-jan', t:['lnat'], d:'2028-01-20', e:['LNAT: last day to book for most other universities', 'LNAT: วันสุดท้ายที่จองสอบสำหรับมหาวิทยาลัยอื่นส่วนใหญ่'], n:['LSE, UCL and King’s need the test taken by 31 December. It closed on 20 January in 2027.', 'LSE, UCL และ King’s ต้องสอบภายใน 31 ธันวาคม ปี 2027 ปิดวันที่ 20 มกราคม'] },
  { k:'step', t:['step'], d:'2028-05-04', e:['STEP: entry deadline (through your exam centre)', 'STEP: ปิดรับสมัคร (ผ่านศูนย์สอบ)'], n:['Only if your Cambridge offer asks for STEP. It was 4 May in 2026, and centres often close a few days earlier.', 'เฉพาะเมื่อข้อเสนอ Cambridge ต้องใช้ STEP ปี 2026 ปิดวันที่ 4 พฤษภาคม และศูนย์สอบมักปิดก่อนไม่กี่วัน'] }
];
