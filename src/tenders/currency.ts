const isoCodes = `
  AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BHD BIF BMD BND BOB BOV
  BRL BSD BTN BWP BYN BZD CAD CDF CHE CHF CHW CLF CLP CNY COP COU CRC CUP
  CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF
  GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR
  KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT
  MOP MRU MUR MVR MWK MXN MXV MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN
  PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE
  SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX
  USD USN UYI UYU UYW UZS VED VES VND VUV WST XAD XAF XAG XAU XBA XBB XBC
  XBD XCD XCG XDR XOF XPD XPF XPT XSU XTS XUA XXX YER ZAR ZMW ZWG
`
  .trim()
  .split(/\s+/);

const currencyWords = [
  "pesos?",
  "dolar(?:es)?",
  "euros?",
  "libras?",
  "yen(?:es)?",
  "yuan(?:es)?",
  "francos?",
  "real(?:es)?",
  "sol(?:es)?",
  "monedas?",
  "divisas?",
  "uf",
  "utm",
  "uta",
  "u\\.\\s*f\\.?",
  "u\\.\\s*t\\.\\s*[ma]\\.?",
  "unidad(?:es)?\\s+de\\s+(?:fomento|valor)",
  "unidad(?:es)?\\s+tributarias?",
];

const moneyWords = [
  "montos?",
  "valor(?:es)?",
  "costos?",
  "precios?",
  "tarifas?",
  "net[oa]s?",
  "brut[oa]s?",
  "total\\s+en",
];

const marker = new RegExp(
  "(?<![\\p{L}\\p{N}])(?:" +
    [...isoCodes, ...currencyWords, ...moneyWords].join("|") +
    ")(?![\\p{L}\\p{N}])",
  "iu",
);

export const unaccented = (value: string) =>
  value.normalize("NFKD").replace(/\p{M}/gu, "");

export const namesMoney = (value: string) =>
  /\p{Sc}/u.test(value) || marker.test(unaccented(value));
