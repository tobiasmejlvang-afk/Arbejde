# Testrapport · Arbejde 3.5.3

**Status 15. december 2026.** Udgivelseskontrol. Testmiljøet brugte Windows, Node.js 24 og Microsoft Edge med separate Playwright-profiler. Beregning og browserprøver anvendte fiktive vagter, lønsedler, planer, brugere og synkroniseringssvar. Ingen produktionskonto eller database var tilknyttet.

## Resultater

| Prøve | Bestået | Fejlet | Sprunget over |
|---|---:|---:|---:|
| Uændret [3.5.2](https://github.com/tobiasmejlvang-afk/Arbejde/commit/b4b1977ee22326455db8604fa2b517c269f4cc90) | 214 | 0 | 0 |
| 3.5.3 inkl. de eksisterende tests | 421 | 0 | 0 |
| Heraf nye juleprøver i `christmas-353.test.js` | 72 | 0 | 0 |
| Heraf øvrige nye prøver | 135 | 0 | 0 |

Første kørsel af hele den oprindelige suite tog 95,37 sekunder. Hele 3.5.3-kørslen med tre samtidige testprocesser tog 31,51 sekunder ved den afsluttende prøve. Maskinbelastning og testopsætninger var forskellige. Tallene er ikke en ydelsesmåling af appen.

**Mangler i sammenligningsgrundlaget.** De oprindelige filer `Arbejde-3.5.2-Julekoersel-Testrapport.pdf`, `Arbejde-3.5.2-Julekoersel-Regressionstests.zip` og `Arbejde-3.5.2-Julekoersel-Rettelser.zip` var ikke tilgængelige. Der foreligger derfor ingen selvstændig reproduktion af de tidligere 69 beståede og 3 fejlede, rettelsens 72 eller den udvalgte delmængde på 205. Ingen eksisterende testfil blev redigeret eller fjernet.

## Før og efter

| Situation | Observeret før rettelse | Kontrolleret efter rettelse |
|---|---|---|
| Start søndag 20/12 kl. 23, normaldag mandag 21/12, kun søndag er ugefri | Formularen satte ugefri på vagten | Mandag er normaldag 1. Søn- og helligdagstid følger stadig kalenderen |
| Registrér 19.–23. december | Kun 21., 22. og 23. blev valgt | Alle kalenderdage viser og gemmer fem datoer. Genforsøg afviser dubletter |
| Uønsket nul på sats 2 | Feltets nulværdi tvang en manuel fordeling | Automatisk ignorerer nul. Udtrykkelig manuel nulværdi kan bevares |
| Satsskift under en vagt | Jobbet leverede ét sæt satser | Hvert tidsrum anvender sin godkendte sats og tilhørende opsparinger |
| Filtrér en prognose til fredag efter fire planlagte dage | Første udviklingsudgave viste dag 1 | Filtreret visning viser dag 5 og fire timers overtid ved en firetimers vagt i firedagesordningen |
| Fiktiv vagt 01–04 på dansk urskiftesøndag | Første udviklingsudgave brugte tre timer i simulatoren | To timer i marts og fire i oktober. Tvetydige klokkeslæt kræver afklaring |

De tre første problemer blev desuden observeret på originalkoden via formularens aflæsning og datovalg. Resultatet for nattevagten uden pause og med fast normal arbejdstid 06.00–15.15 er beskrevet i [beregningsprincipperne](RULES.md). Usikker tid er fortsat markeret.

## Kontroller og forventninger

- De 399 tests fra udviklingsversionen er suppleret med seks migrationstests og 16 tests af ugevisning, løndage og ruter i `calendar-weeks.test.js`, `payday-cycle.test.js` og `route-cycle.test.js`. En lige rute 21. december 2026 fortsætter 4. januar 2027, og en ulige rute 28. december fortsætter 11. januar. Faste planer og historiske ruter blev bevaret.
- Fiktiv 14-dagesløn med fire dages forskydning blev kontrolleret i den samlede app. Kalenderen viste 10. og 23. december 2026 samt 7. og 21. januar 2027. Den individuelle flytning ændrede hverken vagten eller næste løndag. Uge 53 og 1 flugtede med kalenderen ved 320, 390, 800 og 1440 CSS-pixel. En særskilt 390-pixel prøve dækkede rutevalget i registreringsformularen.
- En separat Edge-prøve indlæste først den tidligere 3.5.2-kode og åbnede 3.5.3 på samme lokale sti efter aktivering af den nye service worker. Kopien svarede byte for byte til det oprindelige arbejdsrum. Vagten, Timemap-minutter, manuel nulværdi, fridag, arbejdsplan, billedindhold og pauset timer var bevaret efter offline genåbning. Alle data var fiktive.

- Julematricen har 11 datoer, 3 ordninger og 2 fiktive lønprofiler, i alt 66 kombinationer. Datoerne er 19.–27. og 31. december 2026 samt 1. januar 2027. Seks supplerende scenarier dækker bl.a. natarbejde, to vagter, skift mellem uge 53 og 1 og pauser. Forventede timer og beløb er angivet som faste facitværdier. Fx skal fire timer på en søndag med 100 kr. i grundløn og 50 kr. i tillæg give 600 kr. Ved to ubetalte pauser på tilsammen 45 minutter bliver betalingen 487,50 kr.
- `payroll-353.test.js` omfatter bl.a. gyldighed, samtidige satser, varseldage, tilbagevirkning, delperioder, nattevagter, særskilte tillæg, erstatning, minimum, SH, pension, udbetaling, fridage, ISO-uger, skudår, simulator, afstemning og uafklarede lønarter. Tidligere vagter og nye planer må ikke ændres af prognosen.
- `entry-batch.test.js` og `entry-browser.check.mjs` dækker registrering, timerkladden, faktiske datoer, normaldatoer, konflikter, betalte pauser og manuel fordeling.
- `schedule-353.test.js` og `schedule-ocr.check.mjs` dækker periodeplaner, weekend, navne, årsskifte, positionsdata, dansk OCR og uafklarede erstatningsdage. En syntetisk PDF med og uden tekstlag gav samme brutto på 12.345,67 kr., netto på 8.901,23 kr. og 74,5 normaltimer. Den ukendte lønart forblev uafklaret.
- `legacy-shift.test.js` tilføjer seks regressionstests efter godkendelsen af de oprindelige 399 tests. De dækker den forsinkede nattevagt, som 3.5.2 accepterede, og som kunne blokere åbning i den første 3.5.3-udgave. Fem typer fravær bevares. Ugyldige henvisninger, reelle overlap, dubletter og nye konflikter afvises.
- `migration-sync.test.js`, `pwa-update.test.js` og `pwa-browser.check.mjs` kontrollerer bl.a. uændret før-kopi, gentagen migrering, validering, gendannelse, revisionskonflikter, fotoadskillelse i IndexedDB og pauset timer efter offlineåbning. En ekstra fane eller aktiv timer blokerede opdatering. Efter lukning og godkendelse blev cache skiftet uden ændring af gemte data.
- `payroll-browser.check.mjs` kontrollerede syv lønvisninger ved 320, 390, 800, 1280 og 1536 CSS-pixel uden vandret sideoverløb. Supplerende formularprøver brugte 390, 430, 1280 og 1550. Godkendelse, simulering, lønseddel, eksport og de tre lokale Quality Lab-prøver blev afprøvet. Der er ikke udført en fuld tilgængelighedsrevision eller test med fysisk S Pen, Samsung Internet og installeret app på specifikke enheder.
- [Supabase](supabase/README.md) er gennemgået i lokale kilder, SQL-skabelon og dokumentation. De faktiske adgangsregler i produktion er ikke inspiceret.

## Ydelse og kompatibilitet

`benchmark.mjs` behandler 5.000 fiktive vagter og 5.000 planposter med uændret jobprofil. To serier med hver tre kørsler viste ingen forskelle i kontrollerede felter for brutto, overtid, frivalg, ferie, begge pensionsbidrag, faktisk tid, betalt tid og dagnummer. Samlet brutto var 5.502.870,22 kr. pr. kørsel. Første series median var 1.497 ms mod 969 ms. I den afsluttende serie under samtidig testbelastning var medianen 4.472 ms mod 2.487 ms. Målingen siger kun noget om dette datasæt. Den kontrollerer bagudkompatibilitet, mens tests med faste forventninger kontrollerer selve beregningen.

## Gentag lokalt

Kør i kildekodens rodmappe med Node.js 22.13 eller nyere. Browserprøverne kræver Playwright som separat testværktøj og Chromium eller miljøvariablen `EDGE_PATH` sat til Edge. Browserprøverne bruger egne porte på loopback. Sidste kommando forudsætter en separat mappe med 3.5.2-koden.

```sh
node --test --test-concurrency=3
node check.mjs
node payroll-browser.check.mjs
node entry-browser.check.mjs
node schedule-ocr.check.mjs
node pwa-browser.check.mjs
node benchmark.mjs ../Arbejde-3.5.2
```

Se [afgrænsninger](KNOWN-ISSUES.md) inden opgradering.
