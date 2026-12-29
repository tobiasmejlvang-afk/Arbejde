# Arbejde 3.5.6 · prøveresultater for Kontrolcenter

Grundlaget er hovedgrenens 3.5.5 ved `26f1299`. Kontrol og udvikling foregik på en selvstændig kopi i en særskilt Git-gren. Alle eksempler og data i forsøgene er fiktive. Ingen adgang til at skrive til produktionsdata, ingen sammenlægning og ingen produktionsudgivelse. Gennemgangen omfatter eksisterende funktioner og forskelle fra den tidligere beregning. Den bekræfter ingen overenskomstfortolkning.

## Kontrol før og efter

| Prøve | 3.5.5 | 3.5.6 |
| --- | --- | --- |
| `npm test` | 500 af 500 | 589 af 589 |
| `npm run check` | Bestået | Bestået |
| Vagtformular, gentagelse og timer | Bestået | Bestået |
| Syv lønområder, beregning, aftaleændring, lønseddel, eksport og Quality Lab | Bestået | Bestået |
| Cache, offline, foto, timer, kladde og flere faner | Bestået for den tidligere adfærd | Bestået med bevaret ældre format og separat versionsskift |
| Planimport, lokal dansk OCR, tekstdokument, skannet lønseddel og ukendt lønart | Bestået | Bestået ved genkørsel |
| Kontrolcenter, advarsler og statusændringer | Intet kontrolcenter | Bestået |

Ved første samlede regression blev et problem i oprettelse af job rettet. En ny konfliktprøve blev tilpasset til at konkurrere med den egentlige journalskrivning efter indførelse af en særskilt sikkerhedsmarkør. En ny filterprøve havde forudsat en tougersperiode på en månedskontrakt. Den kontrollerer nu to forskellige novemberdatoer og en dato i oktober. Undervejs er også rettet for små trykflader, en CSS-regel blokeret af CSP og testvalg af henholdsvis felter, gyldighedsdato og knap i arkivet. En kørsel af planimporten overskred ventetiden under offlinegenindlæsning. Samme uændrede test bestod ved genkørsel. Årsagen til tidsoverskridelsen er ikke sikkert bestemt.

De eksisterende versionstjek er opdateret til den nye cache. PWA-prøven kræver nu den oprindelige fil byte for byte ved start, uændret skema efter en udtrykkelig profilændring, en fuld før-kopi og alle nye moduler offline. Den tidligere omgående migrering ved læsning ville bryde kravet om uændrede kildedata. De øvrige migreringsprøver for den tidligere API er bevaret. Ingen eksisterende prøve er fjernet. Node kan advare om PDF.js' valgfrie canvas-understøttelse. PDF og OCR blev også prøvet i browseren.

## Datagrundlag og løn

- Dyb sammenligning af 73 datasæt med otte fiktive profiler gav identiske 2.249 lønrækker, 2.177 dagssummer og 508 lønperioder. Gentagelse og kontrol af kopierede beregningsresultater gav samme 1.727 fund. Der sammenlignes på feltniveau, også satser, minutter, tillæg, opsparing og pension. Sammenligning mod 3.5.5 måler bevarelse. Selvstændige regressioner har derudover konkrete forventede minutter og beløb.
- Prøvet med 3, 4 og 5 dage, akkord, garanti, delte vagter, ekstrakørsel, fravær, sygdom, ferie, erstatningsfridage, betalt og ubetalt pause, Timemap, tilkald, tømninger, weekend, søn- og helligdage, nat og skift af ur. Julekørsel 19.–23. december 2026 omfatter konfigurerede weekendture på 9,25 timer. Prøverne dækker uge 53 med 1.–3. januar, uge 1 fra 4. januar 2027 og ikrafttræden 1. marts 2027.
- 9. november 2026 gav 630 minutter. Fridagsvalg, manglende valg, manuelt nul, ugyldige grænser og genåbning blev kontrolleret. 18. november gav 375 faktiske minutter og særskilt kontrol af 75 minutters ekstraarbejde. I den fiktive prøve med garanti gav det 630 betalte minutter og 1.940,00 kr. i alt. Afklaring af normal tid lod det andet spørgsmål stå åbent. 19. november gav 550 minutter med begge beregningsgrundlag prøvet, gemt og genindlæst.
- Helt dokument og beregninger er sammenlignet før og efter kontrolhandlinger, også ved ukendte felter, tomme felter, manglende valg og nul. Isolerede ændringer, annullering, lagerfejl og nyt forsøg, samtidige ændringer, forkert konto, ældre klient og særskilt historikfletning er prøvet. En afbrudt udskiftning må ikke vise grøn status.
- Reel overgang fra 3.5.5 til 3.5.6 i Edge med hver sin app-cache. En åben kladde og derefter en aktiv timer blokerede opdatering hver for sig. Offlineopstart med kørende timer bevarede hele arbejdsdokumentet, beregningerne, synkroniseringsgrundlaget og billedets bytes. Ventende arbejde blev sendt præcis én gang efter gentilslutning via en lokal simuleret server. Ingen eksterne forespørgsler i denne prøve.

## Browser og billedsammenligning

Windows, Node 24.24.0 og Edge 159 i isolerede Playwright-profiler. Før- og efterbilleder bruger da-DK, Europe/Copenhagen og 20. november 2026 kl. 10.00. Samme arbejdsdokument og 390 × 784 CSS-pixels. Den nye journal har 12 kvitteringer. Fire andre registreringer har 1 + 1 + 2 + 1 advarsler, ingen kritiske fejl. En separat prøve viser flere problemer den 18. november. En tredje viser alle 17 problemer på 16 vagter. Direkte valg, scrollposition, fokus, faner, alle filtertyper, udløb ved dansk midnat, kvittering, fortrydelse, samlet valg, fejl, nul fund, genstart og backup er dækket.

Der er åbnet 16 sider, herunder registreringer, kalender, statistik, eksport, arbejdsplan, ture, vogne, kollegaer, bemanding, affaldscentre og indstillinger. Ingen JavaScript-fejl, manglende aktiver eller ændrede bytes i arbejdsdokumentet under navigationsrunden.

De to visninger er sammenholdt med hver sin referencehalvdel uden midterspalte og kant, ved 390 × 784, både side om side og med 50 % overlejring. Flere gennemløb justerede bl.a. datoformat, tekstlinjer, skjold, ur, indryk, logo og knapafstand. De gennemsnitlige absolutte forskelle i hver farvekanal på skalaen 0–255 faldt fra 15,83 til 15,28 for Overblik og fra 19,57 til 16,24 for Kontrolcenter. Det er en billedmåling, ingen procentvis godkendelsesgrad.

| Position i CSS-pixels | Reference, cirka | Målt |
| --- | ---: | ---: |
| Topbjælkens underkant | 75 | 75 |
| Banner | 94–210 | 95–209 |
| Statusbjælkens start | 176 | 176 |
| Første kontrolkort | 276–592 | 276–593 |
| Næste kort | 604 | 605 |
| Bundmenu | 693 | 692 |

Der er fortsat mindre forskelle i det eksisterende logos billedfil, Inter-gengivelse, skygger, ikonmaterialer og tekstbredde. Den næste sektion på Overblik og næste problem i listen kan ses delvis over bundmenuen. Appens øvrige indhold fortsætter naturligt uden et tomt afstandsstykke. Der er ikke lagt testgrafik ind i appen.

Prøvet med 320 × 700, 360 × 780, 390 × 784, 412 × 892, 800 × 1.280, 1.280 × 800 og 1.536 × 904. De to skærme er kontrolleret med normal og forstørret grundskrift på 22 px, uden vandret dokumentrulning. Kontrollerne omfatter synlige navne og ARIA-navne, udvidelsesstatus, piletaster, Home, End, fokus og mindst 44 × 44 px trykareal, inklusive udvidede klikområder. Centrale farvepar i mørkt og lyst tema er kontrolleret mod 4,5 i kontrast. Der er prøvet lav skærmhøjde på 360 × 400 og CSS for sikre områder.

**Afgrænsning**. Skærmstørrelser, touch og den lavere synlige højde er emuleret. Ingen fysisk Samsung, S Pen, oplæst skærmlæser, Android-tastatur, fysisk skærmudskæring eller produktionskonto er prøvet. Kontroljournalen flyttes manuelt. Den almindelige synkronisering af arbejdsdata er separat.

## Målinger

| Fiktive vagter | Viste kort | Løn og kontrol uden visning | Åbning af kontrolcenter | Ny kontrol | Retur til Overblik |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 100 | 48 | 16 ms | 222 ms | 79 ms | 109 ms |
| 1.000 | 454 | 133 ms | 363 ms | 358 ms | 252 ms |
| 5.000 | 2.254 | 763 ms | 1.396 ms | 1.312 ms | 887 ms |

Enkeltmålinger i Edge ved 390 × 784 frem til anden billedramme under varierende lokal belastning. Før genbrug af datoformater og udsat layout af sammenfoldede kort tog de to største handlinger på 5.000 vagter 4.133 og 3.855 ms. Første indlæsning med lokale aktiver varierede fra 4,5 til 7,7 sekunder under samtidige testkørsler. Der gives ingen garanti for samme hastighed på en anden enhed. I Node tog kontrollen alene 4,11, 38,89 og 180,92 ms som median af tre gennemløb med allerede beregnede lønrækker.

## Gentag prøverne

Brug en ren lokal kopi, Node og lokal Playwright med en kompatibel Chromium-browser. Angiv om nødvendigt PLAYWRIGHT_PATH, NODE_PATH og EDGE_PATH. Sæt tidszonen til Europe/Copenhagen. Kør fra projektmappen.

```text
npm test
npm run check
node entry-browser.check.mjs
node payroll-browser.check.mjs
node pwa-browser.check.mjs
node schedule-ocr.check.mjs
node review-browser.check.mjs after
```

Skærmbilleder skrives som standard i en mappe uden for koden. Den særskilte lokale gennemgangspakke indeholder også sammenligningen, målelog og kontrol af to versioner. Brug aldrig en rigtig profil eller konto til prøverne.
