import type { Language } from '../types/duct';

export interface Translations {
  brand: string;
  nav3d: string;
  nav2d: string;
  navSim: string;
  navBom: string;
  navPresets: string;
  exportDxf: string;
  langSwitch: string;
  inspectorTitle: string;
  secRouting: string;
  secCrossSection: string;
  secMaterial: string;
  secDxf: string;
  tabRoutingShort: string;
  tabCrossShort: string;
  tabMaterialShort: string;
  tabDxfShort: string;
  jobId: string;
  partCode: string;
  addSegment: string;
  removeSegment: string;
  segmentLabel: string;
  totalAngle: string;
  bendDirection: string;
  dirRight: string;
  dirLeft: string;
  dirUp: string;
  dirDown: string;
  dirCustom: string;
  rollAngle: string;
  goreCount: string;
  halfEndGores: string;
  halfEndGoresDesc: string;
  straightOffset: string;
  twistAngle: string;
  shape: string;
  shapeCircular: string;
  shapeElliptical: string;
  shapeRectangular: string;
  shapeTransition: string;
  dimRef: string;
  refID: string;
  refMean: string;
  refOD: string;
  diameter: string;
  endDiameter: string;
  ellipseMajor: string;
  ellipseMinor: string;
  rectWidth: string;
  rectHeight: string;
  radiusMode: string;
  modeCLR: string;
  modeRD: string;
  bendRadius: string;
  rdRatio: string;
  material: string;
  thickness: string;
  autoKFactor: string;
  kFactor: string;
  neutralDia: string;
  weldType: string;
  seamType: string;
  seamOverlap: string;
  seamButtGap: string;
  seamAllowance: string;
  buttWeldGap: string;
  laserPower: string;
  kerfMode: string;
  kerfDefer: string;
  kerfApply: string;
  kerfWidth: string;
  miterLimit: string;
  seamPosition: string;
  kerfFallbackNotice: string;
  revertKerfBtn: string;
  dxfVersion: string;
  samplesPerGore: string;
  leadInOut: string;
  leadInLen: string;
  leadInAngle: string;
  layersLabel: string;
  layoutMode: string;
  layoutPacked: string;
  layoutRow: string;
  sheetWidth: string;
  partSpacing: string;
  // 3D Dock
  camIso: string;
  camFront: string;
  camTop: string;
  camSide: string;
  camFit: string;
  exploded: string;
  wireframe: string;
  showCenterline: string;
  showFlanges: string;
  hideControls: string;
  showControls: string;
  // 2D Controls
  viewSingle: string;
  viewNested: string;
  showDimensions: string;
  resetView: string;
  goreSelect: string;
  cursorCoord: string;
  zoom: string;
  // BOM & Checks
  bomTitle: string;
  validationTitle: string;
  goldenTitle: string;
  runGolden: string;
  noIssues: string;
  totalPieces: string;
  totalWeight: string;
  totalCutLen: string;
  sheetUtil: string;
  neutralDiaShort: string;
  taperRatio: string;
  colCode: string;
  colSegment: string;
  colRole: string;
  colAngle: string;
  colCircumference: string;
  colHeightMinMax: string;
  colArea: string;
  colWeight: string;
  colCutLen: string;
  colStatus: string;
  verifyCadBadge: string;
  statusOk: string;
  statusCheck: string;
  exportCsv: string;
  exportBomJson: string;
  // Presets
  presetsTitle: string;
  saveCurrentPreset: string;
  presetNamePlaceholder: string;
  loadPreset: string;
  deletePreset: string;
  exportJobJson: string;
  importJobJson: string;
  builtinLabel: string;
  customLabel: string;
  importSuccess: string;
  importError: string;
  savedNotice: string;
  // Export Modal
  exportModalTitle: string;
  exportModalSubtitle: string;
  auditPassed: string;
  auditAttention: string;
  downloadPackedDxf: string;
  downloadSingleDxf: string;
  downloadPython: string;
  downloadConfigJson: string;
  close: string;
  entitySummary: string;
  openLoopsLabel: string;
  dupsRemovedLabel: string;
  selfIntLabel: string;
  tablesValidLabel: string;
  handlesValidLabel: string;
  r12RuleLabel: string;
  reducerWarningBanner: string;
  // Straight spool & connected 5mm tab
  addSpoolBtn: string;
  straightSpoolTitle: string;
  connectTabsToggle: string;
  connectTabsDesc: string;
  tabWidthLabel: string;
  tabGapLabel: string;
  tabFullLineLabel: string;
  tabFullLineShort: string;
  connectedSingleLoop: string;
  viewConnected: string;
  spoolCustomDia: string;
  spoolStartDia: string;
  spoolEndDia: string;
  spoolSegmentLabel: string;
  spoolLengthLabel: string;
  spoolTypeStraight: string;
  spoolTypeCone: string;
  spoolSyncDia: string;
  moveUp: string;
  moveDown: string;
  // Simulation tab
  simModeRolling: string;
  simModeBendWeld: string;
  simPlay: string;
  simPause: string;
  simReset: string;
  simSpeed: string;
  simProgress: string;
  simPieceLabel: string;
  simOnePieceStrip: string;
  simStageFlat: string;
  simStageRolling: string;
  simStageClosed: string;
  simStageBending: string;
  simStageFitup: string;
  simStageWelding: string;
  simStageDone: string;
  simRollPasses: string;
  simBendAngle: string;
  simWeldLength: string;
  simRollNoteOnePiece: string;
  simBendNote: string;
  yes: string;
  no: string;
  mm: string;
  kg: string;
  deg: string;
  kw: string;
}

const AR: Translations = {
  brand: 'DuctForge',
  nav3d: 'المجسم ثلاثي الأبعاد',
  nav2d: 'التفريد ثنائي الأبعاد',
  navSim: 'المحاكاة',
  navBom: 'الجدول والفحوصات',
  navPresets: 'القوالب والمشاريع',
  exportDxf: 'تصدير DXF',
  langSwitch: 'EN',
  inspectorTitle: 'معاملات التصميم والتفريد',
  secRouting: 'المسار والاتجاه والقطاعات',
  secCrossSection: 'هندسة المقطع العرضي',
  secMaterial: 'الخامة والتشكيل والـ Kerf',
  secDxf: 'إعدادات تصدير DXF والطبقات',
  tabRoutingShort: 'المسار',
  tabCrossShort: 'المقطع',
  tabMaterialShort: 'الخامة',
  tabDxfShort: 'DXF',
  jobId: 'رقم أمر الشغل',
  partCode: 'بادئة كود القطعة',
  addSegment: 'إضافة كوع متتالي',
  removeSegment: 'حذف',
  segmentLabel: 'كوع',
  totalAngle: 'زاوية الكوع الكلية',
  bendDirection: 'اتجاه الانحناء',
  dirRight: 'يمين (0°)',
  dirLeft: 'يسار (180°)',
  dirUp: 'أعلى (90°)',
  dirDown: 'أسفل (270°)',
  dirCustom: 'زاوية مخصصة',
  rollAngle: 'زاوية التدوير 3D (Roll)',
  goreCount: 'عدد القطاعات',
  halfEndGores: 'قطاعات طرفية نصفية (Half-gores)',
  halfEndGoresDesc: 'القطعتان الطرفيتان بنصف زاوية الشريحة الوسطية لسهولة ربط الشفاه.',
  straightOffset: 'وصلة مستقيمة قبل الكوع',
  twistAngle: 'تدوير بالنسبة للكوع السابق',
  shape: 'شكل المقطع',
  shapeCircular: 'دائري',
  shapeElliptical: 'بيضاوي',
  shapeRectangular: 'مستطيل / مربع',
  shapeTransition: 'تحويلي / مخروطي',
  dimRef: 'مرجع القياس',
  refID: 'داخلي ID',
  refMean: 'متوسط Mean',
  refOD: 'خارجي OD',
  diameter: 'القطر الأساسي',
  endDiameter: 'القطر النهائي (D2)',
  ellipseMajor: 'المحور الأكبر',
  ellipseMinor: 'المحور الأصغر',
  rectWidth: 'العرض (مستوى الانحناء)',
  rectHeight: 'الارتفاع العمودي',
  radiusMode: 'تعريف نصف القطر',
  modeCLR: 'نصف قطر مباشر CLR',
  modeRD: 'نسبة R / D',
  bendRadius: 'نصف قطر المركز (CLR)',
  rdRatio: 'النسبة R / D',
  material: 'نوع الخامة',
  thickness: 'السمك (t)',
  autoKFactor: 'جدول K-factor التلقائي',
  kFactor: 'معامل K-factor',
  neutralDia: 'القطر المحايد الفعلي',
  weldType: 'نوع اللحام',
  seamType: 'نوع الوصلة الطولية',
  seamOverlap: 'تداخل / دسرة',
  seamButtGap: 'لحام تقابلي بفجوة',
  seamAllowance: 'سماح التداخل',
  buttWeldGap: 'فجوة اللحام (Gap)',
  laserPower: 'قدرة الفايبر ليزر',
  kerfMode: 'وضع تعويض القص (Kerf)',
  kerfDefer: 'ترك التعويض لـ CypCut (مسار اسمي 0)',
  kerfApply: 'تطبيق Kerf داخل DXF بـ Miter Limit',
  kerfWidth: 'عرض الشق (Kerf)',
  miterLimit: 'حد الزاوية (Miter Limit)',
  seamPosition: 'موضع خط اللحام',
  kerfFallbackNotice: 'تم رصد تداخل ذاتي محتمل أثناء إزاحة الـ Kerf. يُنصح بترك التعويض لـ CypCut.',
  revertKerfBtn: 'التحويل إلى مسار اسمي (CypCut)',
  dxfVersion: 'إصدار DXF',
  samplesPerGore: 'دقة تقطيع Polylines',
  leadInOut: 'تضمين Lead-in / Lead-out',
  leadInLen: 'طول الدخول',
  leadInAngle: 'زاوية الدخول',
  layersLabel: 'طبقات DXF',
  layoutMode: 'توزيع القطع في الملف',
  layoutPacked: 'لوح تعشيق مدمج (HyperNest)',
  layoutRow: 'صف متتابع منفصل',
  sheetWidth: 'عرض اللوح',
  partSpacing: 'المسافة بين القطع',
  camIso: 'أيزومتري',
  camFront: 'أمامي',
  camTop: 'علوي',
  camSide: 'جانبي',
  camFit: 'ضبط الكل',
  exploded: 'تفكيك القطاعات',
  wireframe: 'شبكي',
  showCenterline: 'المسار المركزي',
  showFlanges: 'الشفاه',
  hideControls: 'إخفاء الشريط',
  showControls: 'إظهار الأدوات',
  viewSingle: 'شريحة مفردة',
  viewNested: 'لوح التعشيق',
  showDimensions: 'الأبعاد والمحاذاة',
  resetView: 'إعادة ضبط',
  goreSelect: 'الشريحة',
  cursorCoord: 'الإحداثيات',
  zoom: 'تكبير',
  bomTitle: 'جدول المواد والقص (BOM)',
  validationTitle: 'فحوصات التصادم والتجميع',
  goldenTitle: 'اختبارات المعايرة الذهبية (Golden Suite)',
  runGolden: 'تشغيل الفحص الذهبي',
  noIssues: 'الهندسة سليمة ولا توجد تعارضات أو تحذيرات حرجة.',
  totalPieces: 'إجمالي القطع',
  totalWeight: 'الوزن التقديري',
  totalCutLen: 'إجمالي مسار القص',
  sheetUtil: 'استغلال اللوح',
  neutralDiaShort: 'القطر المحايد',
  taperRatio: 'نسبة التحويل',
  colCode: 'كود التتبع',
  colSegment: 'المسار',
  colRole: 'النوع',
  colAngle: 'زاوية الشريحة',
  colCircumference: 'المحيط الفعلي',
  colHeightMinMax: 'الارتفاع (أدنى/أقصى)',
  colArea: 'المساحة',
  colWeight: 'الوزن',
  colCutLen: 'طول القص',
  colStatus: 'الحالة',
  verifyCadBadge: 'مراجعة CAD',
  statusOk: 'جاهز',
  statusCheck: 'فحص عينة',
  exportCsv: 'تصدير CSV',
  exportBomJson: 'تصدير JSON',
  presetsTitle: 'مكتبة القوالب والمشاريع المحفوظة',
  saveCurrentPreset: 'حفظ الإعداد الحالي كقالب',
  presetNamePlaceholder: 'اسم القالب (مثال: كوع مدخنة 250 مم)',
  loadPreset: 'تحميل',
  deletePreset: 'حذف',
  exportJobJson: 'تصدير ملف الإعداد JSON',
  importJobJson: 'استيراد JSON',
  builtinLabel: 'قالب قياسي',
  customLabel: 'محفوظ محلياً',
  importSuccess: 'تم استيراد إعداد المشروع بنجاح.',
  importError: 'ملف JSON غير صالح أو يفتقد الحقول الأساسية.',
  savedNotice: 'تم حفظ القالب في المتصفح بنجاح.',
  exportModalTitle: 'حزمة التصدير وتدقيق CypCut DXF',
  exportModalSubtitle: 'فحص تلقائي لإغلاق المسارات، إزالة التكرار، سلامة الطبقات، وصلاحية الإصدار قبل القص.',
  auditPassed: 'جاهز للاستيراد في CypCut / HyperNest',
  auditAttention: 'يتطلب انتباهاً قبل الإنتاج الكمي',
  downloadPackedDxf: 'تحميل DXF الكامل (كل القطع)',
  downloadSingleDxf: 'تحميل DXF للشريحة المحددة',
  downloadPython: 'تحميل سكربت Python (ezdxf / numpy)',
  downloadConfigJson: 'تحميل سجل الإعداد JSON',
  close: 'إغلاق',
  entitySummary: 'ملخص الكيانات حسب الطبقة',
  openLoopsLabel: 'مسارات CUT مفتوحة',
  dupsRemovedLabel: 'نقاط مكررة أُزيلت',
  selfIntLabel: 'تقاطعات Kerf ذاتية',
  tablesValidLabel: 'جداول الطبقات TABLES سليمة',
  handlesValidLabel: 'معرفات Handles فريدة',
  r12RuleLabel: 'R12 بدون LWPOLYLINE / SPLINE',
  reducerWarningBanner: 'تنبيه ورشة: هذا الكوع تحويلي/مخروطي (سمك ≥ 3 مم أو فرق أقطار كبير). راجع عينة على Inventor / SolidWorks قبل القص الكمي.',
  addSpoolBtn: 'إضافة قطعة مستقيمة',
  straightSpoolTitle: 'جزء مستقيم بين الكوعين (Spool)',
  connectTabsToggle: 'ربط جميع الأجزاء بنقطة اتصال (قطعة واحدة)',
  connectTabsDesc: 'يدمج كل القطاعات والوصلات في مسار CUT واحد مغلق متصل بجسر قابل للتعديل (افتراضياً 5 مم) مع خط علام للمساعدة في الفصل أو الدرفلة.',
  tabWidthLabel: 'عرض نقطة الاتصال (Tab)',
  tabGapLabel: 'فجوة القص بين القطع',
  tabFullLineLabel: 'اتصال بخط كامل (بدون حد أقصى للعرض)',
  tabFullLineShort: 'خط كامل',
  connectedSingleLoop: 'مسار واحد متصل (Single Loop)',
  viewConnected: 'متصل (قطعة واحدة)',
  spoolCustomDia: 'تخصيص قطر البداية والنهاية',
  spoolStartDia: 'قطر البداية',
  spoolEndDia: 'قطر النهاية',
  spoolSegmentLabel: 'مستقيم',
  spoolLengthLabel: 'طول القطعة المستقيمة',
  spoolTypeStraight: 'أسطواني مستقيم',
  spoolTypeCone: 'مخروطي / تحويلي',
  spoolSyncDia: 'توحيد مع قطر المقطع',
  moveUp: 'تحريك لأعلى',
  moveDown: 'تحريك لأسفل',
  simModeRolling: 'عملية الدرفلة (قطعة واحدة)',
  simModeBendWeld: 'عملية الثني واللحام',
  simPlay: 'تشغيل',
  simPause: 'إيقاف مؤقت',
  simReset: 'إعادة',
  simSpeed: 'السرعة',
  simProgress: 'التقدم',
  simPieceLabel: 'القطعة',
  simOnePieceStrip: 'الشريحة المتصلة (قطعة واحدة)',
  simStageFlat: 'لوح مسطح جاهز للدخول',
  simStageRolling: 'جاري الدرفلة والتقويس',
  simStageClosed: 'إغلاق الوصلة وجاهزية التلحيم',
  simStageBending: '1 · الثني وتشكيل القطاعات',
  simStageFitup: '2 · التجميع ومطابقة الوصلات',
  simStageWelding: '3 · لحام الوصلات والدرزات',
  simStageDone: 'اكتمل التصنيع',
  simRollPasses: 'أشواط الدرفلة',
  simBendAngle: 'زاوية الإغلاق',
  simWeldLength: 'إجمالي مسار اللحام',
  simRollNoteOnePiece: 'محاكاة درفلة قطعة الصاج المسطحة داخل ماكينة 3 درافيل حتى إغلاق الشكل المطلوب.',
  simBendNote: 'تسلسل تشكيل/ثني كل قطاع، ثم التجميع والمطابقة، ثم تشغيل ماكينة اللحام على الدرزات.',
  yes: 'نعم',
  no: 'لا',
  mm: 'مم',
  kg: 'كجم',
  deg: '°',
  kw: 'kW',
};

const EN: Translations = {
  brand: 'DuctForge',
  nav3d: '3D Assembly',
  nav2d: '2D Flat Pattern',
  navSim: 'Simulation',
  navBom: 'BOM & Checks',
  navPresets: 'Presets',
  exportDxf: 'Export DXF',
  langSwitch: 'عربي',
  inspectorTitle: 'Design & Unfolding Inputs',
  secRouting: 'Path, Routing & Gores',
  secCrossSection: 'Cross-Section Geometry',
  secMaterial: 'Material, Forming & Kerf',
  secDxf: 'DXF Export & Layers',
  tabRoutingShort: 'Path',
  tabCrossShort: 'Section',
  tabMaterialShort: 'Material',
  tabDxfShort: 'DXF',
  jobId: 'Job Number',
  partCode: 'Part Code Prefix',
  addSegment: 'Add Chained Elbow',
  removeSegment: 'Remove',
  segmentLabel: 'Elbow',
  totalAngle: 'Total Bend Angle',
  bendDirection: 'Bend Direction',
  dirRight: 'Right (0°)',
  dirLeft: 'Left (180°)',
  dirUp: 'Up (90°)',
  dirDown: 'Down (270°)',
  dirCustom: 'Custom Roll',
  rollAngle: '3D Roll Angle',
  goreCount: 'Gore Count',
  halfEndGores: 'Half-Gores at Ends',
  halfEndGoresDesc: 'End segments use half the middle sweep angle for clean flange alignment.',
  straightOffset: 'Straight Offset Before Bend',
  twistAngle: 'Twist vs Previous Elbow',
  shape: 'Cross-Section Shape',
  shapeCircular: 'Circular',
  shapeElliptical: 'Elliptical',
  shapeRectangular: 'Rectangular / Square',
  shapeTransition: 'Transition / Reducer',
  dimRef: 'Measurement Ref',
  refID: 'Inside (ID)',
  refMean: 'Mean',
  refOD: 'Outside (OD)',
  diameter: 'Primary Diameter',
  endDiameter: 'End Diameter (D2)',
  ellipseMajor: 'Major Axis',
  ellipseMinor: 'Minor Axis',
  rectWidth: 'Width (Bend Plane)',
  rectHeight: 'Height (Normal)',
  radiusMode: 'Radius Definition',
  modeCLR: 'Direct CLR',
  modeRD: 'R / D Ratio',
  bendRadius: 'Centerline Radius (CLR)',
  rdRatio: 'R / D Ratio',
  material: 'Material',
  thickness: 'Thickness (t)',
  autoKFactor: 'Auto K-Factor Table',
  kFactor: 'K-Factor',
  neutralDia: 'Neutral Axis Diameter',
  weldType: 'Weld Process',
  seamType: 'Longitudinal Seam',
  seamOverlap: 'Overlap / Seam',
  seamButtGap: 'Butt-Weld Gap',
  seamAllowance: 'Overlap Allowance',
  buttWeldGap: 'Butt-Weld Gap',
  laserPower: 'Fiber Laser Power',
  kerfMode: 'Kerf Compensation Mode',
  kerfDefer: 'Defer Kerf to CypCut (0-offset)',
  kerfApply: 'Apply Kerf in DXF (Miter-Limited)',
  kerfWidth: 'Kerf Width',
  miterLimit: 'Miter Limit',
  seamPosition: 'Seam Position',
  kerfFallbackNotice: 'Potential self-intersection detected during kerf offset. Deferring kerf to CypCut is recommended.',
  revertKerfBtn: 'Switch to Nominal (CypCut)',
  dxfVersion: 'DXF Version',
  samplesPerGore: 'Polyline Sampling',
  leadInOut: 'Include Lead-In / Lead-Out',
  leadInLen: 'Lead-In Length',
  leadInAngle: 'Lead-In Angle',
  layersLabel: 'DXF Layers',
  layoutMode: 'Sheet Layout Mode',
  layoutPacked: 'Packed Sheet (HyperNest)',
  layoutRow: 'Single Row Layout',
  sheetWidth: 'Sheet Width',
  partSpacing: 'Part Spacing',
  camIso: 'Iso',
  camFront: 'Front',
  camTop: 'Top',
  camSide: 'Side',
  camFit: 'Fit',
  exploded: 'Exploded Gores',
  wireframe: 'Wireframe',
  showCenterline: 'Centerline',
  showFlanges: 'Flanges',
  hideControls: 'Hide Dock',
  showControls: 'Show Dock',
  viewSingle: 'Single Gore',
  viewNested: 'Nested Sheet',
  showDimensions: 'Dimensions',
  resetView: 'Reset View',
  goreSelect: 'Gore',
  cursorCoord: 'Cursor',
  zoom: 'Zoom',
  bomTitle: 'Bill of Materials (BOM)',
  validationTitle: 'Collision & Assembly Validation',
  goldenTitle: 'Golden Reference Suite',
  runGolden: 'Run Golden Suite',
  noIssues: 'Geometry is clear with no collisions or critical warnings.',
  totalPieces: 'Total Pieces',
  totalWeight: 'Est. Weight',
  totalCutLen: 'Total Cut Length',
  sheetUtil: 'Sheet Utilization',
  neutralDiaShort: 'Neutral Dia',
  taperRatio: 'Taper Ratio',
  colCode: 'Part Code',
  colSegment: 'Route',
  colRole: 'Role',
  colAngle: 'Cut Angle',
  colCircumference: 'Flat Circumference',
  colHeightMinMax: 'Height (Min/Max)',
  colArea: 'Area',
  colWeight: 'Weight',
  colCutLen: 'Cut Len',
  colStatus: 'Status',
  verifyCadBadge: 'CAD Check',
  statusOk: 'Ready',
  statusCheck: 'Verify',
  exportCsv: 'Export CSV',
  exportBomJson: 'Export JSON',
  presetsTitle: 'Workshop Presets & Saved Jobs',
  saveCurrentPreset: 'Save Current as Preset',
  presetNamePlaceholder: 'Preset name (e.g. Stack Elbow 250mm)',
  loadPreset: 'Load',
  deletePreset: 'Delete',
  exportJobJson: 'Export Job JSON',
  importJobJson: 'Import JSON',
  builtinLabel: 'Standard Preset',
  customLabel: 'Saved Locally',
  importSuccess: 'Job configuration imported successfully.',
  importError: 'Invalid JSON file or missing required fields.',
  savedNotice: 'Preset saved locally in browser.',
  exportModalTitle: 'Export Bundle & CypCut DXF Audit',
  exportModalSubtitle: 'Automatic contour closure, deduplication, layer table, and version compliance audit.',
  auditPassed: 'Ready for CypCut / HyperNest',
  auditAttention: 'Attention Required Before Batch Cut',
  downloadPackedDxf: 'Download Full DXF (All Gores)',
  downloadSingleDxf: 'Download Selected Gore DXF',
  downloadPython: 'Download Python Script (ezdxf / numpy)',
  downloadConfigJson: 'Download Job Config JSON',
  close: 'Close',
  entitySummary: 'Entity Count by Layer',
  openLoopsLabel: 'Open CUT Loops',
  dupsRemovedLabel: 'Duplicates Removed',
  selfIntLabel: 'Kerf Self-Intersections',
  tablesValidLabel: 'Valid LAYER Tables',
  handlesValidLabel: 'Unique Entity Handles',
  r12RuleLabel: 'R12 Free of LWPOLYLINE / SPLINE',
  reducerWarningBanner: 'Shop Warning: Tapered/reducer elbow (t ≥ 3 mm or steep taper ratio). Verify one sample in Inventor / SolidWorks before batch cutting.',
  addSpoolBtn: 'Add Straight Section',
  straightSpoolTitle: 'Straight Spool Between Elbows',
  connectTabsToggle: 'Connect All Parts via Tab (One Piece)',
  connectTabsDesc: 'Fuses all gores and spools into ONE closed CUT contour bridged by an adjustable neck (5 mm default) with a MARK score line across each joint.',
  tabWidthLabel: 'Tab Bridge Width',
  tabGapLabel: 'Slot Gap Between Parts',
  tabFullLineLabel: 'Full-Line Connection (Full Width)',
  tabFullLineShort: 'Full Line',
  connectedSingleLoop: 'Single Connected Loop',
  viewConnected: 'Connected (1-Piece)',
  spoolCustomDia: 'Custom Start / End Diameters',
  spoolStartDia: 'Start Dia (D1)',
  spoolEndDia: 'End Dia (D2)',
  spoolSegmentLabel: 'Straight',
  spoolLengthLabel: 'Straight Length',
  spoolTypeStraight: 'Straight Cylinder',
  spoolTypeCone: 'Tapered Cone',
  spoolSyncDia: 'Match Duct Dia',
  moveUp: 'Move Up',
  moveDown: 'Move Down',
  simModeRolling: 'Plate Rolling (1-Piece)',
  simModeBendWeld: 'Bending & Welding',
  simPlay: 'Play',
  simPause: 'Pause',
  simReset: 'Reset',
  simSpeed: 'Speed',
  simProgress: 'Progress',
  simPieceLabel: 'Piece',
  simOnePieceStrip: 'Connected Strip (1-Piece)',
  simStageFlat: 'Flat Blank Ready',
  simStageRolling: 'Rolling Through 3-Roll Machine',
  simStageClosed: 'Seam Closed · Ready for Tack',
  simStageBending: '1 · Forming & Bending Gores',
  simStageFitup: '2 · Fit-Up & Alignment',
  simStageWelding: '3 · Welding Longitudinal & Miter Seams',
  simStageDone: 'Fabrication Complete',
  simRollPasses: 'Est. Passes',
  simBendAngle: 'Closure Angle',
  simWeldLength: 'Total Weld Path',
  simRollNoteOnePiece: 'Live 3-roll bending simulation curving the flat single-piece blank into its final profile.',
  simBendNote: 'Step-by-step forming/bending of every piece, miter fit-up alignment, and live seam welding.',
  yes: 'Yes',
  no: 'No',
  mm: 'mm',
  kg: 'kg',
  deg: '°',
  kw: 'kW',
};

export function getTranslations(lang: Language): Translations {
  return lang === 'ar' ? AR : EN;
}
