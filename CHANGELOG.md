# Ændringslog

## 3.5.3 · 15. december 2026

### Rettede fejl

- Ved opgradering bevares også ældre registreringer, hvor en forsinket nattevagt og fravær har samme normale arbejdsdato, men ligger på hver sin kalenderdato uden tidsmæssigt overlap. Lønvisningen beder om manuel kontrol.

- Formular og forhåndsvisning kunne hente ugefri fra startdatoen ved arbejde ind i næste uge. Normal arbejdsdato styrer nu uge og dag uanset gemmeform. Faktiske kalenderintervaller afgør tidsbestemte tillæg.
- Gentagelser udelod weekender. Seks datovalg, samlet konfliktkontrol og forhåndsvisning omfatter nu hele den valgte periode. Et eventuelt skift fra fridag kræver et valg.
- Et nul i sats 2 kunne tilsidesætte automatikken. Der er nu et direkte valg, før manuel fordeling kan anvendes. Gemte ældre værdier bevares.
- Flere delvagter deler en normaldag, dagsgaranti, dagsbeløb og almindeligt minimum. Tilkald har særskilt valg. Beregningen tager højde for betalt pause, flere ubetalte pauser, nettotal fra Timemap, ændret mødetid og klokkeomstilling.
- Ændrede vilkår kan have virkningsdato. Ved nattevagt kan de faktiske kalenderdele have forskellige satser. Overarbejdets grundløn tælles én gang.
- Rettet aflæsning af weekendkolonner, datoovergange, navnevarianter og uafklarede tabelfelter. Ukendte eller gentagne lønarter kræver kontrol. Flere lønsedler med overlappende optjeningsperioder udløser manuel afstemning.
- Beskyttet tidligere data ved fuldt lager, ugyldig import, synkroniseringskonflikt og konkurrerende faner. Fotos adskilles mellem arbejdsrum. Manglende skyrevision må ikke blot overskrives.

### Nye funktioner og ændringer

- Ugenummer i kalenderen og gennemgående 14-dagesrytme for ture ved årsskifte. Lønkalenderen viser ugen og kan flytte en enkelt lønudbetaling. Den oplyste juleløn flyttes til 23. december for den relevante NVF-rytme.

- Dansk kalender, lokale mærkedage og individuelle aftalefridage, særlige arbejdsperioder og ubemandede tømmedage. Ingen tømmedag udløser løn.
- Lønregler & Aftaler med satsændringer, historik, kilder, efterbetaling, særskilte tillægsregler, grundlag for pension og opsparinger samt kontobevægelser.
- Lønkalender, varsler, lønkontrol med lokal PDF-læsning, beregningsforklaring og tidslinje, lønassistent samt sammenligning af fiktive vagter og år.
- Prognose for planlagte vagter, også når visningen begynder midt i ugen. Vejledende løn under aktiv timer og bevarede pauser ved genindlæsning.
- Dansk OCR i en lokal worker, grafitgrå og orange lønvisninger, tastaturbetjening og tilpasning til smalle skærme. Quality Lab åbnes aktivt.
- Skemamærke 353 med før-kopi, gendannelsesmuligheder og opdateringsbesked. Cache bundet til appens sti og version. Lokale sikkerhedsændringer i SQL-skabelonen er ikke installeret i en database.
- Fælles beregningsresultat anvendes i afstemning, forklaring og prognoser. Indeks for datoer med ugefri reducerer gentagne opslag i større planer.

Se [testrapport](TEST-REPORT-3.5.3.md), [lønregler](PAYROLL-RULES.md) og [åbne spørgsmål](KNOWN-ISSUES.md).

## 3.5.2 · Sammenligningsgrundlag

Versionen prioriterede løntimer og bevarede Timemap-nettotid ved redigering af oplysninger uden betydning for varigheden. Udgangspunktet er [b4b1977](https://github.com/tobiasmejlvang-afk/Arbejde/commit/b4b1977ee22326455db8604fa2b517c269f4cc90).
