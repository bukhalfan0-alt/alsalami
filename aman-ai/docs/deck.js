const pptxgen = require('pptxgenjs');
const p = new pptxgen();
p.layout = 'LAYOUT_WIDE'; // 13.33 x 7.5
p.author = 'AMAN'; p.title = 'أمان — حماية الأطفال بالذكاء الاصطناعي';
const W = 13.33, H = 7.5, M = 0.62;
const NAVY='0F2A3F', NAVY2='15384F', TEAL='0FA3A3', TEAL2='14B8A6', INK='1F2937', MUTED='6B7280', CARD='F2F7F8', LINE='D9E3E6', GOLD='E0A43B', WHITE='FFFFFF';
const F='Arial';
const tb = (o)=>Object.assign({fontFace:F,isTextBox:true,rtlMode:true,align:'right',margin:0},o);
function footer(s,dark){ s.addText('أمان · AMAN AI', tb({x:M,y:H-0.42,w:3.4,h:0.3,fontSize:9,color:dark?'7FB8B0':MUTED,align:'left',rtlMode:false}));
  if(!dark) s.addText('© 2025 محمد خلفان السلامي', tb({x:(W-4)/2,y:H-0.42,w:4,h:0.3,fontSize:8.5,color:MUTED,align:'center'})); // on dark slides darkCopy() prints the readable centre line
  s.addText('مقترح X10 رقم 126969', tb({x:W-3.4-M,y:H-0.42,w:3.4,h:0.3,fontSize:9,color:dark?'7FB8B0':MUTED})); }
function darkCopy(s){ s.addText('© 2025 محمد خلفان السلامي · جميع الحقوق محفوظة', tb({x:(W-8)/2,y:H-0.4,w:8,h:0.3,fontSize:8.5,color:'7FB8B0',align:'center'})); }
function title(s,txt){ s.addText(txt, tb({x:M,y:0.5,w:W-2*M,h:0.9,fontSize:30,bold:true,color:NAVY})); }
// list row: numbered teal circle (right) + text (right aligned)
function rows(s, items, y0, rh, opts={}){
  const cx = W-M-0.5;
  items.forEach((it,i)=>{
    const y = y0 + i*rh;
    s.addText(String(i+1), tb({x:cx,y:y+0.06,w:0.5,h:0.5,shape:p.ShapeType.ellipse,fill:{color:opts.dark?TEAL2:TEAL},line:{type:'none'},fontSize:16,bold:true,color:WHITE,align:'center',valign:'middle',rtlMode:false}));
    const tw = cx-0.25-M;
    if(Array.isArray(it)){
      s.addText(it[0], tb({x:M,y:y,w:tw,h:0.42,fontSize:17,bold:true,color:opts.dark?WHITE:NAVY,valign:'middle'}));
      s.addText(it[1], tb({x:M,y:y+0.4,w:tw,h:0.4,fontSize:12.5,color:opts.dark?'B8CDD4':MUTED,valign:'middle'}));
    } else {
      s.addText(it, tb({x:M,y:y,w:tw,h:rh-0.12,fontSize:16,color:opts.dark?'E6EEF0':INK,valign:'middle'}));
    }
  });
}

// 1 — TITLE (dark)
let s=p.addSlide(); s.background={color:NAVY}; darkCopy(s);
s.addText('AMAN · أمان', tb({x:W-M-2.0,y:0.55,w:2.0,h:0.62,shape:p.ShapeType.roundRect,rectRadius:0.31,fill:{color:TEAL},line:{type:'none'},fontSize:16,bold:true,color:WHITE,align:'center',valign:'middle',rtlMode:false}));
s.addText('أمان', tb({x:M,y:2.0,w:W-2*M,h:1.1,fontSize:60,bold:true,color:WHITE}));
s.addText('حماية الأطفال في الألعاب الرقمية والمنزل بالذكاء الاصطناعي', tb({x:M,y:3.15,w:W-2*M,h:0.8,fontSize:24,color:'CFE6E8'}));
s.addText([
 {text:'رصد مؤشرات الاستدراج والتنمر والابتزاز وتنبيه ولي الأمر مبكراً — ',options:{color:'9FBCC4'}},
 {text:'ضمن الصلاحيات المعتمدة',options:{color:TEAL2,bold:true}},
], tb({x:M,y:4.0,w:W-2*M,h:0.6,fontSize:15}));
s.addText('محمد خلفان السلامي · الرقم العسكري 304778 · الإدارة العامة للذكاء الاصطناعي والأمن الرقمي',
  tb({x:M,y:H-0.95,w:W-2*M,h:0.4,fontSize:13,color:'8FB0B8'}));

// 2 — PROBLEM (light)
s=p.addSlide(); title(s,'المشكلة'); footer(s);
rows(s,[
 ['تعرّض الأطفال للإساءة والاستغلال','عبر محادثات الألعاب والإنترنت والتواصل مع الغرباء'],
 ['صعوبة الاكتشاف المبكر','الخطر يمر دون أن يلحظه ولي الأمر في حينه'],
 ['تنوّع اللهجات والرموز','عبارات التهديد والاستدراج بالعامية يصعب رصدها بالأدوات العامة'],
 ['محدودية أدوات الحماية','وضعف تكاملها مع منصات الألعاب، وقلة الأدوات العربية'],
],1.7,1.25);

// 3 — WHAT IS AMAN (dark, 3 pillars)
s=p.addSlide(); s.background={color:NAVY}; darkCopy(s);
s.addText('ما هو أمان', tb({x:M,y:0.5,w:W-2*M,h:0.8,fontSize:30,bold:true,color:WHITE})); footer(s,1);
s.addText('نظام حماية أُسري يعمل داخل المنزل، يجمع فلترة الشبكة لكل الأجهزة مع تحليل المحتوى بالذكاء الاصطناعي المحلي، ثم ينبّه ولي الأمر — بلا تجسس مخفي ولا كسر تشفير.',
  tb({x:M,y:1.35,w:W-2*M,h:0.9,fontSize:16,color:'CFE6E8'}));
const pill=[['حماية الشبكة','كل جهاز في البيت تمر طلباته عبر أمان'],['تحليل ذكي محلي','يصنّف الخطر ويفهم اللهجة الخليجية'],['تنبيه ومراجعة','تنبيه فوري وقرار بشري من ولي الأمر']];
const cw=(W-2*M-2*0.4)/3;
pill.forEach((c,i)=>{ const x=W-M-cw-i*(cw+0.4);
  s.addShape(p.ShapeType.roundRect,{x,y:2.7,w:cw,h:2.6,rectRadius:0.14,fill:{color:NAVY2},line:{color:TEAL,width:1}});
  s.addText(String(i+1),tb({x:x+cw-0.95,y:2.95,w:0.55,h:0.55,shape:p.ShapeType.ellipse,fill:{color:TEAL},line:{type:'none'},fontSize:18,bold:true,color:WHITE,align:'center',valign:'middle',rtlMode:false}));
  s.addText(c[0],tb({x:x+0.2,y:3.7,w:cw-0.5,h:0.5,fontSize:19,bold:true,color:WHITE}));
  s.addText(c[1],tb({x:x+0.2,y:4.25,w:cw-0.4,h:0.9,fontSize:13.5,color:'B8CDD4'})); });

// 4 — HOW IT WORKS (light, 3 layers)
s=p.addSlide(); title(s,'كيف يعمل'); footer(s);
rows(s,[
 ['طبقة الشبكة (DNS)','كل جهاز يتصل بواي فاي البيت تمر طلباته عبر أمان: حظر المواقع الضارة وإلزام البحث الآمن — لكل الأجهزة حتى غير المُسجّلة'],
 ['طبقة التحليل (ذكاء اصطناعي محلي)','يقرأ النصوص المتاحة له ويصنّف الخطر: منخفض / متوسط / عالٍ / حرج، مع نوع الخطر'],
 ['طبقة التنبيه والمراجعة','تنبيه فوري في اللوحة وعلى الجوال، مع الحظر أو الإبلاغ بعد مراجعة ولي الأمر'],
],1.75,1.4);
s.addShape(p.ShapeType.roundRect,{x:M,y:H-1.15,w:W-2*M,h:0.6,rectRadius:0.12,fill:{color:CARD},line:{color:LINE,width:1}});
s.addText('الربط يتم مرة واحدة من إعداد الراوتر، فتُحمى كل الأجهزة تلقائياً — وأي جهاز جديد يدخل الواي فاي يُحمى بنفسه',
  tb({x:M+0.2,y:H-1.15,w:W-2*M-0.4,h:0.6,fontSize:13,bold:true,color:NAVY,valign:'middle'}));

// 5 — CHILD PROTECTION (light)
s=p.addSlide(); title(s,'حماية الطفل والتحكم الأبوي'); footer(s);
rows(s,[
 ['حماية حسب العمر','عمر الطفل يحدد حساسية التحليل وطريقة الشرح له'],
 ['تحكم أبوي','وقت النوم، حد يومي للألعاب، وقت مذاكرة، وحظر تطبيقات محددة'],
 ['وضع رمضان ووقت الصلاة','الألعاب تتوقف عند الأذان، ووقت النوم يتأخر في رمضان'],
 ['المكافآت وطلب الوقت','الطفل يطلب وقتاً إضافياً وولي الأمر يوافق أو يرفض'],
 ['مؤشر الحالة الأسبوعي','متابعة مؤشرات التنمر والاستدراج على مدى أسابيع'],
],1.65,1.06);

// 6 — AI ANALYSIS (dark)
s=p.addSlide(); s.background={color:NAVY}; darkCopy(s);
s.addText('تحليل المحتوى بالذكاء الاصطناعي', tb({x:M,y:0.5,w:W-2*M,h:0.8,fontSize:30,bold:true,color:WHITE})); footer(s,1);
s.addText('تصنيف الخطورة', tb({x:M,y:1.35,w:W-2*M,h:0.4,fontSize:15,bold:true,color:TEAL2}));
const sev=[['منخفض','16A34A'],['متوسط','CA8A04'],['عالٍ','EA580C'],['حرج','DC2626']];
const sw2=(W-2*M-3*0.3)/4;
sev.forEach((c,i)=>{ const x=W-M-sw2-i*(sw2+0.3);
  s.addText(c[0],tb({x,y:1.85,w:sw2,h:0.7,shape:p.ShapeType.roundRect,rectRadius:0.12,fill:{color:c[1]},line:{type:'none'},fontSize:17,bold:true,color:WHITE,align:'center',valign:'middle'})); });
s.addText('أنواع الخطر المرصودة', tb({x:M,y:2.85,w:W-2*M,h:0.4,fontSize:15,bold:true,color:TEAL2}));
s.addText('الاستدراج · التنمر · الابتزاز · التهديد · إيذاء النفس · المخدرات · التطرف · المحتوى الإباحي · الدردشة مع الغرباء',
  tb({x:M,y:3.3,w:W-2*M,h:0.6,fontSize:15,color:'E6EEF0'}));
rows(s,[
 ['دعم اللهجة الخليجية','محرّك وقاموس يتعرف على التهديد والتنمر بالعامية والرموز، مع ضبط دقة لتقليل الإنذارات الكاذبة'],
 ['المصادر المسموحة للتحليل','إضافة المتصفح · ديسكورد · روبلوكس وماينكرافت · الاستماع بموافقة وعلم الموجودين · بلاغ الطفل'],
],4.1,1.35,{dark:true});

// 7 — NETWORK GUARD (light)
s=p.addSlide(); title(s,'حماية الشبكة والمنزل'); footer(s);
rows(s,[
 ['قوائم حماية تتحدث يومياً','برمجيات خبيثة وتصيّد من مصادر عامة، وحظر إعلانات اختياري'],
 ['مراقبة الكاميرات والأجهزة الذكية','ينبّه عند اتصال جهاز بخدمة جديدة غير معتادة'],
 ['كشف انتحال الراوتر','تنبيه عند محاولة جهاز انتحال عنوان الراوتر'],
 ['تذكير تحديث البرامج ومراقبة الإنترنت','تذكير دوري لتحديث الأجهزة، وتنبيه عند انقطاع النت'],
],1.7,1.22);

// 8 — FAMILY (light)
s=p.addSlide(); title(s,'العائلة'); footer(s);
rows(s,[
 ['الحماية خارج المنزل','تُحمى جوالات الأطفال على بيانات الجوال وواي فاي المدرسة — بعلم الطفل'],
 ['شاشة العائلة','صفحة لجهاز في الصالة تعرض الوقت المتبقي لكل طفل فقط'],
 ['ملخص أسبوعي','تقرير للطباعة أو المشاركة — أرقام فقط بدون نص أي محادثة'],
 ['تنبيهات تيليجرام وحساب ولي أمر ثانٍ','تنبيه ولي الأمر أينما كان، وصلاحية كاملة للأم'],
],1.7,1.22);

// 8b — IMPACT METRICS (light): how success is measured in the pilot
s=p.addSlide(); title(s,'مؤشر قياس الأثر'); footer(s);
s.addText('النظام يقيس أثره بأرقام فعلية من التجربة — لا أرقام مُفترضة', tb({x:M,y:1.3,w:W-2*M,h:0.4,fontSize:14,color:MUTED}));
const kpis=[['دقة التنبيهات','نسبة التنبيهات الصحيحة مقابل الإنذارات الخاطئة، من تقييم ولي الأمر'],
 ['زمن استجابة ولي الأمر','الوسيط بين وصول التنبيه ومراجعته'],
 ['نسبة تغطية الأجهزة','الأجهزة التي تمر فعلاً عبر الحماية من إجمالي أجهزة المنزل'],
 ['التنبيهات المُصعّدة والمُعالَجة','ما تم تصعيده لعدم المراجعة، وما تمت معالجته']];
kpis.forEach((c,i)=>{ const col=i%2, rw=i<2?0:1; const cw=(W-2*M-0.4)/2; const x=M+col*(cw+0.4); const y=2.05+rw*1.95;
  s.addShape(p.ShapeType.roundRect,{x,y,w:cw,h:1.7,rectRadius:0.12,fill:{color:CARD},line:{color:LINE,width:1}});
  s.addText(c[0], tb({x:x+0.3,y:y+0.22,w:cw-0.6,h:0.5,fontSize:18,bold:true,color:NAVY}));
  s.addText(c[1], tb({x:x+0.3,y:y+0.8,w:cw-0.6,h:0.75,fontSize:12.5,color:MUTED}));
});

// 8c — EXPANSION ROADMAP (dark)
s=p.addSlide(); s.background={color:NAVY}; darkCopy(s);
s.addText([{text:'خارطة طريق التوسّع ',options:{color:WHITE}},{text:'— من المنزل إلى الوطن',options:{color:TEAL2}}],
  tb({x:M,y:0.5,w:W-2*M,h:0.8,fontSize:28,bold:true})); footer(s,1);
rows(s,[
 ['المنزل (الحالي)','تجربة في منزل واحد: حماية الشبكة، التحليل، التنبيهات، الحراسة الصوتية الظاهرة'],
 ['الحيّ / المجمّع','عدة منازل، لوحة لكل أسرة، وتقارير مجمّعة بلا بيانات شخصية'],
 ['المدرسة','حماية شبكة المدرسة، تنبيه المرشد الطلابي، ومواءمة سياسات الوزارة'],
 ['وطني','منصة وطنية اختيارية للأسر، بإشراف جهة مختصة ومعايير خصوصية موحّدة'],
],1.55,1.3,{dark:true});

// 8d — PLANNED TECHNICAL ENHANCEMENTS (dark)
s=p.addSlide(); s.background={color:NAVY}; darkCopy(s);
s.addText([{text:'تحسينات تقنية مخطّطة ',options:{color:WHITE}},{text:'— بعد مرحلة التجربة',options:{color:TEAL2}}],
  tb({x:M,y:0.5,w:W-2*M,h:0.8,fontSize:28,bold:true}));
s.addText('بنود أمنية مؤجّلة بشكل مدروس، تُنفَّذ مع ترحيل بيانات آمن — الوعي بها جزء من نضج المشروع', tb({x:M,y:1.3,w:W-2*M,h:0.4,fontSize:13.5,color:'B8CDD4'})); footer(s,1);
rows(s,[
 ['ربط التشفير بهوية السجل (AAD لكل صف)','تقييد كل حقل مشفّر بهوية صفه لمنع أي إعادة استخدام للبيانات المشفّرة — يتطلب ترحيلاً يعيد تشفير البيانات الحالية دون فقدانها'],
 ['فصل الإعدادات لكل أسرة','جعل إعدادات التنبيه والبوابة مستقلة لكل أسرة — أساس مرحلتَي الحيّ والوطني'],
 ['نسخة سجل تدقيق خارج الجهاز','بثّ سجل التدقيق الموقّع إلى تخزين خارجي للقراءة فقط، ليصبح أي حذف محلي قابلاً للكشف من طرف ثالث'],
],1.95,1.5,{dark:true});

// 9 — PRIVACY & LAW (dark) — key slide
s=p.addSlide(); s.background={color:NAVY}; darkCopy(s);
s.addText([{text:'الخصوصية والإطار القانوني ',options:{color:WHITE}},{text:'— جوهر التصميم',options:{color:TEAL2}}],
  tb({x:M,y:0.5,w:W-2*M,h:0.8,fontSize:28,bold:true})); footer(s,1);
rows(s,[
 ['لا تجسس مخفي','الاستماع من جهاز ظاهر بعلم الموجودين، مع شريط أحمر دائم وموافقة قبل كل تشغيل'],
 ['لا كسر تشفير','لا يفتح واتساب أو سناب، ولا يتجاوز صلاحيات نظام التشغيل'],
 ['تحليل بلا حفظ وتشفير كامل','خيار "تحليل فقط بدون حفظ"، وكل ما يُحفظ مشفّر AES-256'],
 ['محلي ومراجعة بشرية','لا يخرج أي محتوى من المنزل، والقرار النهائي لولي الأمر'],
],1.55,1.3,{dark:true});

// 10 — WHAT IT DOES NOT DO (light)
s=p.addSlide(); title(s,'ما لا يفعله النظام عمداً'); footer(s);
s.addText('الوعي بالحدود القانونية والأخلاقية جزء من قوة المقترح', tb({x:M,y:1.35,w:W-2*M,h:0.4,fontSize:14,color:MUTED}));
const pairs=[['تسجيل صوت مخفي في جهاز الطفل','تجسس — مخالف للقانون والمبدأ'],
 ['قراءة واتساب وسناب وإنستقرام','محادثات مشفّرة؛ قراءتها كسر للتشفير'],
 ['تجاوز صلاحيات نظام التشغيل','غير قانوني وغير آمن'],
 ['الحظر أو الإبلاغ تلقائياً','القرار بشري بعد مراجعة ولي الأمر'],
 ['إرسال بيانات الأطفال لجهة خارجية','الخصوصية؛ كل شيء يبقى محلياً']];
pairs.forEach((c,i)=>{ const y=1.95+i*1.0;
  s.addShape(p.ShapeType.roundRect,{x:M,y,w:W-2*M,h:0.85,rectRadius:0.1,fill:{color:CARD},line:{color:LINE,width:1}});
  s.addShape(p.ShapeType.roundRect,{x:W-M-0.35,y:y+0.2,w:0.0,h:0.45,rectRadius:0,fill:{color:CARD}});
  s.addText('✕',tb({x:W-M-0.7,y,w:0.5,h:0.85,fontSize:18,bold:true,color:'DC2626',align:'center',valign:'middle',rtlMode:false}));
  s.addText(c[0],tb({x:W/2+0.1,y,w:W/2-M-0.75,h:0.85,fontSize:15.5,bold:true,color:NAVY,valign:'middle'}));
  s.addText(c[1],tb({x:M+0.2,y,w:W/2-0.3,h:0.85,fontSize:13,color:MUTED,valign:'middle'})); });
footer(s);

// 11 — LIMITS & CURRENT PILOT (light)
s=p.addSlide(); title(s,'الحدود الصادقة والتجربة الحالية'); footer(s);
rows(s,[
 ['المحادثات المشفّرة لا تُقرأ','يبقى التحكم بالوقت والحظر فعّالاً، وتكمّلها أدوات أولياء الأمور الرسمية'],
 ['الوقت تقريبي','يُحسب من نشاط الشبكة لا من الجهاز نفسه'],
 ['تجربة منزلية ببيانات اصطناعية','جميع الوحدات مغطّاة باختبارات آلية'],
 ['النتائج مستهدفة ولم تُثبت ميدانياً','الخطوة التالية: قياس دقة التنبيهات وزمن الاستجابة قبل التوسّع'],
],1.65,1.22);

// 11b — AI & OPTIONAL MODELS (light)
s=p.addSlide(); title(s,'الذكاء الاصطناعي والنماذج'); footer(s);
s.addText('تحليل محلي داخل المنزل — وقدرات إضافية جاهزة تُفعّل بتثبيت نموذج محلي', tb({x:M,y:1.35,w:W-2*M,h:0.4,fontSize:14,color:MUTED}));
rows(s,[
 ['تحليل المحتوى وتصنيف الخطورة','محرك يحلل النص ويصنّف نوع الخطر ودرجته، مع دعم اللهجة الخليجية — يعمل الآن'],
 ['تحويل الكلام لنص (Whisper)','للحراسة الصوتية الظاهرة، محلياً داخل المنزل — يعمل عند تثبيت النموذج'],
 ['فحص الصورة قبل الإرسال','تحذير الطفل على جهازه قبل إرسال صورة غير لائقة — جاهز، يحتاج نموذجاً محلياً'],
 ['كشف التزييف الصوتي (Deepfake)','تنبيه عند صوت مُصطنع يقلّد أحد العائلة — جاهز، يحتاج نموذجاً محلياً'],
],1.9,1.2);

// 12 — CLOSING (dark)
s=p.addSlide(); s.background={color:NAVY}; darkCopy(s);
s.addText('أمان',tb({x:W/2-0.55,y:1.7,w:1.1,h:1.1,shape:p.ShapeType.ellipse,fill:{color:TEAL},line:{type:'none'},fontSize:22,bold:true,color:WHITE,align:'center',valign:'middle'}));
s.addText('حماية فعّالة ضمن الصلاحيات المعتمدة', tb({x:M,y:3.1,w:W-2*M,h:0.8,fontSize:30,bold:true,color:WHITE,align:'center'}));
s.addText('شكراً لكم', tb({x:M,y:4.0,w:W-2*M,h:0.7,fontSize:22,color:TEAL2,align:'center'}));
s.addText('محمد خلفان السلامي · مقترح X10 رقم 126969 · الإدارة العامة للذكاء الاصطناعي والأمن الرقمي',
  tb({x:M,y:H-1.0,w:W-2*M,h:0.4,fontSize:13,color:'8FB0B8',align:'center'}));

p.writeFile({fileName:'/home/user/alsalami/aman-ai/docs/AMAN-presentation-ar.pptx'}).then(f=>console.log('WROTE',f));
