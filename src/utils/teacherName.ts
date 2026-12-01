const NAME_AR_MAP: Record<string, { ar: string; gender: 'm' | 'f' }> = {
  // Male names
  sobhy: { ar: 'صبحي', gender: 'm' },
  sobhi: { ar: 'صبحي', gender: 'm' },
  adel: { ar: 'عادل', gender: 'm' },
  ahmed: { ar: 'أحمد', gender: 'm' },
  ahmad: { ar: 'أحمد', gender: 'm' },
  mohamed: { ar: 'محمد', gender: 'm' },
  mohammed: { ar: 'محمد', gender: 'm' },
  muhammad: { ar: 'محمد', gender: 'm' },
  mahmoud: { ar: 'محمود', gender: 'm' },
  mostafa: { ar: 'مصطفى', gender: 'm' },
  mustafa: { ar: 'مصطفى', gender: 'm' },
  ali: { ar: 'علي', gender: 'm' },
  omar: { ar: 'عمر', gender: 'm' },
  youssef: { ar: 'يوسف', gender: 'm' },
  yousef: { ar: 'يوسف', gender: 'm' },
  yusuf: { ar: 'يوسف', gender: 'm' },
  khaled: { ar: 'خالد', gender: 'm' },
  khalid: { ar: 'خالد', gender: 'm' },
  tarek: { ar: 'طارق', gender: 'm' },
  tariq: { ar: 'طارق', gender: 'm' },
  hassan: { ar: 'حسن', gender: 'm' },
  hasan: { ar: 'حسن', gender: 'm' },
  hussein: { ar: 'حسين', gender: 'm' },
  ibrahim: { ar: 'إبراهيم', gender: 'm' },
  ismail: { ar: 'إسماعيل', gender: 'm' },
  karim: { ar: 'كريم', gender: 'm' },
  kareem: { ar: 'كريم', gender: 'm' },
  sherif: { ar: 'شريف', gender: 'm' },
  walid: { ar: 'وليد', gender: 'm' },
  waleed: { ar: 'وليد', gender: 'm' },
  hany: { ar: 'هاني', gender: 'm' },
  hani: { ar: 'هاني', gender: 'm' },
  amr: { ar: 'عمرو', gender: 'm' },
  tamer: { ar: 'تامر', gender: 'm' },
  islam: { ar: 'إسلام', gender: 'm' },
  eslam: { ar: 'إسلام', gender: 'm' },
  ayman: { ar: 'أيمن', gender: 'm' },
  ashraf: { ar: 'أشرف', gender: 'm' },
  essam: { ar: 'عصام', gender: 'm' },
  sameh: { ar: 'سامح', gender: 'm' },
  yasser: { ar: 'ياسر', gender: 'm' },
  yaser: { ar: 'ياسر', gender: 'm' },
  alaa: { ar: 'علاء', gender: 'm' },
  sayed: { ar: 'سيد', gender: 'm' },
  elsayed: { ar: 'السيد', gender: 'm' },
  ramadan: { ar: 'رمضان', gender: 'm' },
  gamal: { ar: 'جمال', gender: 'm' },
  ehab: { ar: 'إيهاب', gender: 'm' },
  ihab: { ar: 'إيهاب', gender: 'm' },
  hesham: { ar: 'هشام', gender: 'm' },
  hisham: { ar: 'هشام', gender: 'm' },
  sherine: { ar: 'شيرين', gender: 'f' },
  mina: { ar: 'مينا', gender: 'm' },
  kerolos: { ar: 'كيرلس', gender: 'm' },
  george: { ar: 'جورج', gender: 'm' },
  peter: { ar: 'بيتر', gender: 'm' },
  mark: { ar: 'مارك', gender: 'm' },
  michael: { ar: 'مايكل', gender: 'm' },
  bishoy: { ar: 'بيشوي', gender: 'm' },
  ramy: { ar: 'رامي', gender: 'm' },
  rami: { ar: 'رامي', gender: 'm' },
  shady: { ar: 'شادي', gender: 'm' },
  fady: { ar: 'فادي', gender: 'm' },
  hazem: { ar: 'حازم', gender: 'm' },
  hatem: { ar: 'حاتم', gender: 'm' },
  bassem: { ar: 'باسم', gender: 'm' },
  basem: { ar: 'باسم', gender: 'm' },
  osama: { ar: 'أسامة', gender: 'm' },
  oussama: { ar: 'أسامة', gender: 'm' },
  medhat: { ar: 'مدحت', gender: 'm' },
  magdy: { ar: 'مجدي', gender: 'm' },
  mamdouh: { ar: 'ممدوح', gender: 'm' },
  redha: { ar: 'رضا', gender: 'm' },
  reda: { ar: 'رضا', gender: 'm' },
  saad: { ar: 'سعد', gender: 'm' },
  saeed: { ar: 'سعيد', gender: 'm' },
  salah: { ar: 'صلاح', gender: 'm' },
  samir: { ar: 'سمير', gender: 'm' },
  taha: { ar: 'طه', gender: 'm' },
  wael: { ar: 'وائل', gender: 'm' },
  ziad: { ar: 'زياد', gender: 'm' },
  eyad: { ar: 'إياد', gender: 'm' },
  seif: { ar: 'سيف', gender: 'm' },
  hamza: { ar: 'حمزة', gender: 'm' },
  abdallah: { ar: 'عبدالله', gender: 'm' },
  abdelrahman: { ar: 'عبدالرحمن', gender: 'm' },
  mohsen: { ar: 'محسن', gender: 'm' },
  nabil: { ar: 'نبيل', gender: 'm' },
  nasser: { ar: 'ناصر', gender: 'm' },
  emad: { ar: 'عماد', gender: 'm' },
  moamen: { ar: 'مؤمن', gender: 'm' },
  moaz: { ar: 'معاذ', gender: 'm' },
  hosam: { ar: 'حسام', gender: 'm' },
  hossam: { ar: 'حسام', gender: 'm' },
  // Female names
  rana: { ar: 'رنا', gender: 'f' },
  rafeek: { ar: 'رفيق', gender: 'm' },
  rafik: { ar: 'رفيق', gender: 'm' },
  sara: { ar: 'سارة', gender: 'f' },
  sarah: { ar: 'سارة', gender: 'f' },
  salma: { ar: 'سلمى', gender: 'f' },
  nour: { ar: 'نور', gender: 'f' },
  noor: { ar: 'نور', gender: 'f' },
  nourhan: { ar: 'نورهان', gender: 'f' },
  mariam: { ar: 'مريم', gender: 'f' },
  maryam: { ar: 'مريم', gender: 'f' },
  mona: { ar: 'منى', gender: 'f' },
  heba: { ar: 'هبة', gender: 'f' },
  aya: { ar: 'آية', gender: 'f' },
  fatma: { ar: 'فاطمة', gender: 'f' },
  fatima: { ar: 'فاطمة', gender: 'f' },
  eman: { ar: 'إيمان', gender: 'f' },
  iman: { ar: 'إيمان', gender: 'f' },
  asmaa: { ar: 'أسماء', gender: 'f' },
  marwa: { ar: 'مروة', gender: 'f' },
  mai: { ar: 'مي', gender: 'f' },
  may: { ar: 'مي', gender: 'f' },
  dina: { ar: 'دينا', gender: 'f' },
  reem: { ar: 'ريم', gender: 'f' },
  hadeer: { ar: 'هدير', gender: 'f' },
  nesma: { ar: 'نسمة', gender: 'f' },
  yara: { ar: 'يارا', gender: 'f' },
  nadia: { ar: 'نادية', gender: 'f' },
  amira: { ar: 'أميرة', gender: 'f' },
  shaimaa: { ar: 'شيماء', gender: 'f' },
  doaa: { ar: 'دعاء', gender: 'f' },
  hala: { ar: 'هالة', gender: 'f' },
  hend: { ar: 'هند', gender: 'f' },
  yasmin: { ar: 'ياسمين', gender: 'f' },
  yasmine: { ar: 'ياسمين', gender: 'f' },
  basma: { ar: 'بسمة', gender: 'f' },
  menna: { ar: 'منة', gender: 'f' },
  nada: { ar: 'ندى', gender: 'f' },
  farah: { ar: 'فرح', gender: 'f' },
  habiba: { ar: 'حبيبة', gender: 'f' },
  hagar: { ar: 'هاجر', gender: 'f' },
  omnia: { ar: 'أمنية', gender: 'f' },
  samar: { ar: 'سمر', gender: 'f' },
  nehad: { ar: 'نهاد', gender: 'f' },
  ghada: { ar: 'غادة', gender: 'f' },
  rania: { ar: 'رانيا', gender: 'f' },
  ola: { ar: 'علا', gender: 'f' },
  merna: { ar: 'ميرنا', gender: 'f' },
  marina: { ar: 'مارينا', gender: 'f' },
  christine: { ar: 'كريستين', gender: 'f' },
  mariana: { ar: 'ماريانا', gender: 'f' },
};

const IGNORED_WORDS = new Set([
  'mr',
  'mrs',
  'ms',
  'miss',
  'dr',
  'prof',
  'eng',
  'teacher',
  'science',
  'sci',
  'admin',
  'demo',
  'guest',
  'user',
  'test',
  'g4',
  'grade4',
  'ppt',
  'official',
  'eg',
  'egypt',
]);

function phoneticEnglishToArabic(raw: string): string {
  let s = raw.toLowerCase().trim();
  if (!s) return '';
  // Franco-Arabic digits embedded inside a word
  s = s
    .replace(/3/g, 'ع')
    .replace(/7/g, 'ح')
    .replace(/5/g, 'خ')
    .replace(/2/g, 'أ')
    .replace(/6/g, 'ط')
    .replace(/8/g, 'ق')
    .replace(/9/g, 'ص')
    .replace(/\d+/g, '');

  const pairs: [RegExp, string][] = [
    [/sh/g, 'ش'],
    [/ch/g, 'ش'],
    [/th/g, 'ث'],
    [/kh/g, 'خ'],
    [/gh/g, 'غ'],
    [/ph/g, 'ف'],
    [/oo/g, 'و'],
    [/ou/g, 'و'],
    [/ee/g, 'ي'],
    [/aa/g, 'ا'],
  ];
  pairs.forEach(([re, ar]) => {
    s = s.replace(re, ar);
  });

  const charMap: Record<string, string> = {
    a: 'ا',
    b: 'ب',
    c: 'ك',
    d: 'د',
    e: 'ي',
    f: 'ف',
    g: 'ج',
    h: 'ه',
    i: 'ي',
    j: 'ج',
    k: 'ك',
    l: 'ل',
    m: 'م',
    n: 'ن',
    o: 'و',
    p: 'ب',
    q: 'ق',
    r: 'ر',
    s: 'س',
    t: 'ت',
    u: 'و',
    v: 'ف',
    w: 'و',
    x: 'كس',
    y: 'ي',
    z: 'ز',
  };

  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (i === 0 && (ch === 'a' || ch === 'e')) {
      out += ch === 'a' ? 'أ' : 'إ';
    } else if (i === s.length - 1 && ch === 'a') {
      out += 'ا';
    } else if (i === 0 && ch === 'o') {
      out += 'أو';
    } else {
      out += charMap[ch] || ch;
    }
  }
  return out;
}

export interface ArabicTeacherInfo {
  arabicFirstName: string;
  arabicFullName: string;
  titleAr: 'مستر' | 'مس';
  greetingPhraseAr: string; // e.g., "يا مستر صبحي" or "يا مستر"
}

export function extractArabicTeacherFromUsername(
  rawUsername?: string,
  isDemo?: boolean
): ArabicTeacherInfo {
  const cleanRaw = String(rawUsername || '').trim();
  if (!cleanRaw || isDemo || /^(demo|guest|user|test)$/i.test(cleanRaw)) {
    return {
      arabicFirstName: '',
      arabicFullName: '',
      titleAr: 'مستر',
      greetingPhraseAr: 'يا مستر',
    };
  }

  // If already contains Arabic letters, extract them directly
  if (/[\u0600-\u06FF]/.test(cleanRaw)) {
    const arWords = cleanRaw
      .replace(/[^\u0600-\u06FF\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    const first = arWords[0] || '';
    const isFemale = /^(مس|أستاذة|استاذة|مى|مي|رنا|سارة|سلمى|نور|مريم|منى|هبة|آية|فاطمة|إيمان|أسماء|مروة|دينا|ريم|هدير|نسمة|يارا|نادية|أميرة|شيماء|دعاء|هالة|هند|ياسمين)/.test(
      first
    );
    const titleAr: 'مستر' | 'مس' = isFemale ? 'مس' : 'مستر';
    const full = arWords.slice(0, 2).join(' ');
    return {
      arabicFirstName: first,
      arabicFullName: full,
      titleAr,
      greetingPhraseAr: first ? `يا ${titleAr} ${first}` : `يا ${titleAr}`,
    };
  }

  // Split email local-part, separators, camelCase, and Franco-Arabic boundaries like sobhy3adel
  const localPart = cleanRaw.split('@')[0];
  const spaced = localPart
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([a-zA-Z])([3725689][a-zA-Z])/g, '$1 $2')
    .replace(/[._\-+]+/g, ' ');

  const rawTokens = spaced
    .split(/\s+/)
    .map((t) => t.trim())
    .filter(Boolean);

  let detectedGender: 'm' | 'f' | null = null;
  const meaningfulTokens: string[] = [];

  for (const tok of rawTokens) {
    const low = tok.toLowerCase();
    if (/^(mrs|ms|miss)$/.test(low)) {
      detectedGender = 'f';
      continue;
    }
    if (/^(mr|dr)$/.test(low)) {
      if (!detectedGender) detectedGender = 'm';
      continue;
    }
    // Strip trailing pure digits (e.g. ahmed99 -> ahmed)
    const strippedDigits = low.replace(/\d+$/g, '');
    if (!strippedDigits || IGNORED_WORDS.has(strippedDigits)) continue;

    // If digits remain inside as pure number, skip
    if (/^\d+$/.test(strippedDigits)) continue;

    // Handle tokens that start with Franco digit like 3adel -> 3 + adel
    const francoFirst = strippedDigits.match(/^([3725689])([a-z]{2,})$/);
    if (francoFirst) {
      const prefixAr =
        francoFirst[1] === '3'
          ? 'ع'
          : francoFirst[1] === '7'
          ? 'ح'
          : francoFirst[1] === '5'
          ? 'خ'
          : francoFirst[1] === '2'
          ? 'أ'
          : francoFirst[1] === '6'
          ? 'ط'
          : francoFirst[1] === '8'
          ? 'ق'
          : 'ص';
      const rest = francoFirst[2];
      if (francoFirst[1] === '3' && rest === 'adel') {
        meaningfulTokens.push('عادل');
        continue;
      }
      const mappedRest = NAME_AR_MAP[rest]?.ar || phoneticEnglishToArabic(rest);
      meaningfulTokens.push(`${prefixAr}${mappedRest}`);
      continue;
    }

    meaningfulTokens.push(strippedDigits);
  }

  const arTokens: string[] = meaningfulTokens.slice(0, 2).map((tok, idx) => {
    if (/[\u0600-\u06FF]/.test(tok)) return tok;
    const hit = NAME_AR_MAP[tok];
    if (hit) {
      if (idx === 0 && !detectedGender) detectedGender = hit.gender;
      return hit.ar;
    }
    return phoneticEnglishToArabic(tok);
  });

  const titleAr: 'مستر' | 'مس' = detectedGender === 'f' ? 'مس' : 'مستر';
  const arabicFirstName = arTokens[0] || '';
  const arabicFullName = arTokens.join(' ');

  return {
    arabicFirstName,
    arabicFullName,
    titleAr,
    greetingPhraseAr: arabicFirstName
      ? `يا ${titleAr} ${arabicFirstName}`
      : `يا ${titleAr}`,
  };
}
