# Testrapport · Arbejde 3.5.7

30. december 2026 · Lokal udviklingsbranch `codex/rettelser-3.5.7` fra den offentliggjorte 3.5.6, commit `92931a2af2df926971834a35b1d2b78c7c423854`.

## Resultat

| Kontrol | Resultat |
|---|---|
| Baseline 3.5.6 i den separate kopi | 589 bestået, 0 fejlet |
| Automatiske tests i 3.5.7 | 646 bestået, 0 fejlet, 0 afbrudt, 0 sprunget over |
| Syntaks og offlinepakke | Bestået, 84 programfiler med indholdskontrol |
| Lokal Edge 159 · isolerede profiler med fiktive data | Otte beståede forløb |
| Arbejdsdokument ved versionsskift | Uændrede lagrede bytes, billeder, timer, beregningsfelter og synkroniseringsgrundlag i opgraderingsprøven |

Der er tilføjet 57 automatiske tests. Ingen oprindelige tests er fjernet. Forventet cachenummer i opdateringstesten følger versionen. Ved sletning fra en hurtigliste kræver den eksisterende test nu, at alle valg stadig findes efter en mislykket gemning. Den afprøver fortsat, at en vellykket gentagelse fjerner præcis det valgte element.

## Sporbarhed

Numrene følger [rettelseslisten](RELEASE-NOTES-3.5.7.md).

| Fund | Nye tests | Hovedkontrol |
|---|---:|---|
| 1 · `ui-handlers.test.js` | 4 | Fejl, senere gemning, standardværdier og vellykket gentagelse for registrering, plan, rute og job |
| 2–6 · `357-safety.test.js` | 15 | Afbrudt gendannelse, nyere indhold, beskadigede kopier, billeder, oprindelige felter og timer ved kontoskift |
| 7 · `pwa-browser.check.mjs` | Edge | Tom cache, én forkert programfil, afvisning af hele pakken og efterfølgende korrekt genopbygning |
| 8–14 · `357-pay.test.js` | 18 | Minimum, dagsbeløb, øre, midnat, pauser, foreløbige minutter, historisk fravær og fokus på redigerbart felt |
| 15–18 · `357-control.test.js` | 7 | Manuel overtid, overlappende sedler, påske og historiske registreringstyper |
| 19–24 · `357-plans.test.js` | 13 | Personlig fridag, manglende ordning, flyttet plan, ugegrænse, skøn, kalender og delvagter |

## Før og efter

Testene bruger fiktive beløb og eksplicitte forventninger. Ingen satser er aktiveret i brugerprofilerne.

| Fiktiv situation | 3.5.6 | 3.5.7 |
|---|---|---|
| Bekræftet sletning med simuleret fuldt lager, Annuller og senere profilændring | 16 af 17 poster tilbage | 17 af 17 tilbage |
| Tre timer og en times tilkald med fire timers dags- og tilkaldsminimum | 400 eller 700 kr. afhængigt af rækkefølge | 700 kr. i begge rækkefølger |
| 100 kr. og 150 kr. med Højeste og tidsvindue | 250 kr. | 150 kr. |
| 335 minutter à 160,14 kr. opdelt af pause | 894,11 kr. | 894,12 kr. |
| Lørdag kl. 22 til søndag kl. 02 | 240 minutter til fordeling | 120 minutter til fordeling, samme brutto |
| 156 minutters overtid på et job med manuel regel uden fordeling | Kunne fremstå afstemt | Foreløbigt, selv ved samme brutto |
| To sedler for én vagt med fire timer | Otte timer i sammenligningen | Afstem manuelt |
| En anden medarbejders fridag ved samme job | 1.250 kr. | 700 kr. |

## Otte browserforløb

1. **Opgradering.** To versioner på samme lokale adresse. 3.5.6 med nattevagt, foto, fravær, ekstraopgave, plan, aktiv timer og en usynkroniseret ændring. Både en åben kladde og timeren blokerede genindlæsning. 3.5.7 kunne starte offline og genindlæses med kun den nye cache. Den ventende ændring blev afleveret præcis én gang til en simuleret server.
2. **Lagerfejl.** Reelt klik på Slet, efterfulgt af simuleret fejl i browserens lager, Annuller og vellykket ændring på en anden side. Kontrol med og uden fejl. Begge bevarede 17 poster.
3. **PWA.** Udskudt migrering, før-kopi, genopbygning af manglende cache, afvisning af en bevidst forkert fil, billedadskillelse, timer, to faner og opdatering. Ved første kørsel pegede den nye test på en omvendt rækkefølge af HTML-elementerne. Den korrigerede test kontrollerer det synlige hovedområde efter genopbygningen og bestod. Ved den bevidste 503-side efterspurgte browseren desuden et valgfrit favicon ved roden. Appens egne ikoner er kontrolleret.
4. **Kontrolcenter.** Direkte fokus, historik, udløb, filtre, tastatur, godkendelse, fejl, genindlæsning, tom tilstand, 44 px betjeningsområder og normal samt forstørret visning ved bredder fra 320 til 1.536 px.
5. **Registrering.** Normaldato, automatisk og manuelt nul, seks gentagelsesvalg, weekend, dublet, betalt pause, tilkald og timer ved skift til sommertid.
6. **Løn.** Syv visninger ved fem bredder, simulator, satsændringer, godkendelse, regler, lønseddel, eksport og Quality Lab.
7. **PDF og OCR.** Lokale tekstfiler og skannede PDF-eksempler, ukendte lønarter, weekendkolonner, uge 53 og særlige arbejdsperioder.
8. **Navigation.** Gennemgang af menuer, formularer, annullering, kontrolgenveje og tilbage-navigation med uændret arbejdsdokument.

## Gentagelse og grænser

Kør `npm test` og `npm run check` i projektmappen. Browserprøverne i pakken anvender Playwright, en separat profil og en lokal browser. Angiv eventuelt `PLAYWRIGHT_PATH` og `EDGE_PATH`. Til Kontrolcenter anvendes `node review-browser.check.mjs after`. De udvidede lokale integrationsprøver for versionsskift, sletning og navigation ligger ved siden af udviklingskopien.

Ingen produktionstest eller ændring af database. Fysiske Samsung-enheder, S Pen og tvangslukning med fuldt lager er ikke dækket. Bekræft indhold på den konkrete enhed før et versionsskift. Se [kendte begrænsninger](KNOWN-ISSUES.md).
