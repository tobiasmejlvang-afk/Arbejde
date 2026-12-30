# Ændringslog

## 3.5.8 · anden prøveversion

- Adressefelter understøtter indsatte ruter, indledende punkttegn, skjulte mellemrum og browserens automatiske udfyldning. Ruteopslaget bruger altid de viste felter.
- Alternativ adressesøgning hos Photon og ét genforsøg ved forbigående netfejl. Der vises status for hvert trin og samlede kilometer ved resultatet.
- Ny offlineversion `v3.5.8-r2` adskiller de to prøveversioner.

## 3.5.8 · befordringsfradrag

- Tilføjet **Befordringsfradrag** i menuen og ved lønværktøjerne. Registrerede datoer giver en automatisk arbejdsdagstæller. Årsopgørelse og forskudsopgørelse deler turen, mens månedsskøn kun indgår i forskuddet.
- Automatiske vejafstande ved aktivt opslag og manuel indtastning i begge retninger. Lokale dagsrettelser, fravalg og varsler ved flere ture.
- Satser efter indkomstår og bopæl, synlig opdeling ved 24 og 120 km samt kopiering i hele kroner. Læs [grundlaget](BEFORDRING.md).
- Ny offlinepakke. Arbejdsdata, lønregler og synkronisering bruger fortsat de eksisterende formater. [Testresultater](TEST-REPORT-3.5.8.md).

## 3.5.7 · særskilt udviklingsversion

- Sikker sletning ved lagerfejl, kontrolleret gendannelse, bevaring af ældre dokumenter, billeder og timer samt genopbygning af en manglende offlinepakke.
- Rettet minimumsbetaling, dagsbeløb, afrunding, sats- og pausekontrol, kontrolhistorik, lønseddelafstemning og simulering i uger med helligdage.
- Fælles grundlag for egne planer, normal arbejdstid, delvagter, overnatninger og timer.
- [Alle 24 rettelser](RELEASE-NOTES-3.5.7.md) · [Test](TEST-REPORT-3.5.7.md) · [Versionsskift](MIGRATION-3.5.7.md)

## 3.5.6 · til gennemgang

- Tilføjet kontrolbanner, direkte adgang til hver afvigelse, tid i dag, den eksisterende timer og Kontrolcenter med tre faner, filtrering, samlet godkendelse og frister i dansk tid.
- Skilt registreringer fra problemer og kontrolkvitteringer fra løn. Nye problemkoder følger beregningens faktiske valg. Tidligere advarselstekster kan stadig bruges i andre visninger.
- Rettet sammenblanding af historisk uvalgt grundlag, faktisk start, aftalte tider, ekstratur, fridag og bevidst nul på sats 2. Ingen nye satser eller ændret betaling.
- Vagt- og jobformularer sammenligner kladden med de viste startværdier. De viser den berørte løn før gemning og bevarer kladden, hvis en ændring af en eksisterende post ikke kan gemmes.
- Åbning af en ældre arbejdsfil medfører ikke længere en automatisk migreringsskrivning. Kontroljournalen har egen validering, backup og konflikthåndtering. En afbrudt udskiftning af arbejdsrummet skal afsluttes før næste godkendelse.
- Opdateret mobilvisning, tilgængelighed, cache og lokal testpakke. Se [afgrænsninger](KNOWN-ISSUES.md) og [testresultater](TEST-REPORT-3.5.6.md).

## 3.5.5 · 25. december 2026

- En stigning på 4,50 kr. uden kendt grundløn blev vist som timeløn. Lønkalenderen viser nu, at grundlønnen mangler, og udelader prognosen.
- En ubetalt pause uden klokkeslæt markeres til kontrol, hvis der er skift i søn- eller helligdagsstatus eller lønprofil over midnat, også ved samme overtidssats.
- Kalenderen afviser ugyldige datoer, forkortede datoer og tidsstempler.
- Ny offlinecache til 3.5.5. Skema 353, lagernøgler, billeder, timer, arbejdsplaner, satser og registreringer bevares.

## 3.5.4 · 20. december 2026

- Lønoverblikket viser timer, løn og timetillæg for arbejde på søn- og helligdage som en del af brutto. Forhåndsvisning, forklaring og simulator bruger de samme intervaller.
- Ældre ATL-vagter får nu også automatisk søn- og helligdagssats for relevante minutter efter midnat. Manuelle valg bevares og afvigelser markeres.
- En juleaftens- eller nytårsaftensvagt helt uden almindelig arbejdstid får ikke længere en ekstra akkordgaranti. En nattevagt flytter ikke automatisk næste dags grænse til den foregående aftens faktiske start.
- Reglen **Højeste** sammenligner fulde beløb ved en arbejdsfri helligdag. Der advares ved arbejde på samme kalenderdag, ved manglende satser og ved styktillæg, der kun dækker en del af vagten.
- Registrerede vagter kobles til den rigtige plan ved skift af dato og gentagelser. Prognosen tæller delvagter sammen og undlader en ny advarsel om manglende plantider, når vagten allerede er registreret.
- Dataskemaet er fortsat 353. Der kræves ingen omskrivning af tidligere sikkerhedskopier.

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
