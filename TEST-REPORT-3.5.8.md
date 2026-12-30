# Testrapport · Arbejde 3.5.8

30. december 2026 · Lokal udviklingsgren `codex/befordring-3.5.8` på baggrund af `main` ved `d9066a2`. Fiktive arbejdsrum og isolerede browserprofiler. Ingen personlige arbejdsregistreringer, private adresser, produktionskonto eller databaseændringer.

## Automatiske prøver

| Område | Resultat |
|---|---:|
| Før ændringerne, 3.5.7 | 646 af 646 |
| Nye prøver af satser, optælling og lokal lagring | 34 af 34 |
| Nye prøver af adresser, rute og fejlsvar | 19 af 19 |
| Samlet afsluttende Node-test | 699 af 699 |
| Fejl, oversprungne eller annullerede | 0 |
| Syntaks og integritet | Godkendt, 88 offlinefiler |

Der er brugt `node --test --test-reporter=spec` og `node check.mjs` med dansk tidszone. Cacheversionen og de eksisterende versionstests følger 3.5.8. De nye prøver bruger faste forventninger, bl.a. [Skattestyrelsens eksempler og satser](BEFORDRING.md). Ingen af de 646 eksisterende prøver er fjernet.

## Hvad der er afprøvet

- Satsgrænser ved 24 og 120 km, særlige bopælsområder, tre indkomstår, manglende satser, forskellige afstande ud og hjem, brøkdele af km, hele kroner og beløbet nul.
- Fravær, weekend, to vagter eller job samme dato, nattevagt, sletning, flytning, årsskifte, skudår, månedsskøn, manglende afstand, fravalg og lokale dagsændringer.
- Uklar eller ukendt adresse, ens adresser, afvist vejrute, ugyldige koordinater, netfejl, annullering, dobbelte opslag og tjenestens kapacitet.
- Et nyt browsertjek fandt en kollision med kalenderens klik på en dato. Dagsrækkerne fik deres egen markering. En fast regressionstest kontrollerer nu, at fravalg ikke åbner registreringsformularen.
- Ved 60 km dagligt og 192 fiktive arbejdsdage i 2026 forventedes 11.520 km og 21.911,04 kr. med den almindelige sats. Visningen stemte. En formularprøve viste, at en ekstra gemt arbejdsdag giver 342,36 kr. for tre dage, og at de samme 20 forventede dage stadig giver 2.282,40 kr.

## Browser og opdatering

Edge 159 på Windows. Browserprøverne er selvstændige og indgår ikke i de 699 Node-tests.

| Prøve | Resultat |
|---|---|
| `commute-browser.check.mjs` | Bestået. Siden åbner fra Løn. Prøven omfatter adresseopslag med simulerede svar, manuel rettelse, lagring uden adresse, kopiering og blokeret udklipsholder, et år med 192 arbejdsdage, skift til 2027, beskadigede indstillinger samt bredder på 320, 390, 800, 1280 og 1440 px. |
| `entry-browser.check.mjs` | Bestået. Vagter, fridag, gentagelser, tilkald, pauser, timer og skift til sommertid. |
| `payroll-browser.check.mjs` | Bestået. Syv lønvisninger, fem bredder, simulator, afstemning, satser, eksport og Quality Lab. |
| `review-browser.check.mjs` | Bestået. Kontrolcenter, kladder, godkendelser, historik, lagerfejl og syv bredder med normal og forstørret tekst. |
| `schedule-ocr.check.mjs` | Bestået ved ny kørsel efter en tidsgrænse under cacheinstallation. Uændret test. Dansk OCR, weekendkolonner, tekstdokument og scannet lønseddel fungerede offline. |
| `pwa-browser.check.mjs` | Bestået. Cachegendannelse, versionsbeskyttelse, offlineopstart, billedlager, flere faner, pauseret timer og godkendt opdatering. |
| Separat lokal navigationsprøve | Bestået. Alle hovedsider inkl. Befordringsfradrag, ingen ubehandlede JavaScript-fejl og uændret arbejdsdokument. |
| Separat opgradering 3.5.7 → 3.5.8 | Bestået. Kladde og aktiv timer forhindrede genindlæsning. Efter opdateringen var arbejdsdata, billeder, beregninger og synkroniseringsgrundlag uændrede. Offlineoptællingen viste 0 dage i 2025 og 2 i 2026. En ventende lokal ændring blev afleveret én gang til en simuleret modtager. |

Opgradering og navigation kan efterprøves i den lokale leverancemappe med `node ../upgrade.mjs` og `node ../nav.mjs nav` fra mappen Arbejde, når den tidligere testkopi også er tilgængelig. Browserprøverne kræver Playwright og en Chromium-browser. Der er anvendt `PLAYWRIGHT_PATH`, `EDGE_PATH` og `NODE_PATH` fra det separate testmiljø.

## Anden prøveversion · v3.5.8-r2

Fejlmeldingen kunne ikke genskabes stabilt med to korrekt udfyldte felter i den første udgave. Der blev afprøvet alternative indtastningsformer, automatisk udfyldning uden inputhændelser og midlertidige fejl. Flere præcise, modstridende koordinater afvises stadig. En alternativ søgning tillader ingen andre husnumre eller adresser. Begrænsning fra tjenesten med HTTP 429 medfører ingen automatisk gentagelse.

En separat prøve i en isoleret Edge-profil fra den lokale forhåndsvisning bekræftede, at en samlet indsat rute gav to vellykkede adresseopslag og ruteafstande i begge retninger. Efter genstart uden net var kilometerne bevaret og adressefelterne tomme. Den konkrete rute er udeladt af projekt, testfiler og dokumentation.

En særskilt opgraderingsprøve fra den første lokale 3.5.8 til `v3.5.8-r2` kontrollerede, at kladden og timeren blokerede genindlæsning. Efter aktivering blev de samme syntetiske arbejdsdata, billeder, lønfelter og synkroniseringsoplysninger bevaret. Den opdaterede ruteside blev genåbnet offline.

## Eksterne tjenester og begrænsninger

Et opslag mellem to offentlige seværdigheder i København gav 896 m ud og 1.213 m hjem via Photon og FOSSGIS i Node. De første to direkte forsøg i Edge nåede den oprindelige tidsgrænse på 18 sekunder, og der var også et netudfald ved gentagelse i Node. En ny måling viste 8,8 sekunder for ét adresseopslag alene. Den samlede tidsgrænse for de tre forespørgsler er derfor ændret til 35 sekunder og dækket af en test af annullering. Den efterfølgende direkte prøve fra den færdige app i Edge gav HTTP 200 ved alle tre kald, samme to afstande og ingen adresse i lokal lagring. Ved nyt udfald kan man afbryde og skrive km selv.

Ingen fysisk telefon eller tablet er testet. Der er hverken logget ind på TastSelv eller foretaget indberetning. Se [vejledning og afgrænsning](BEFORDRING.md).
