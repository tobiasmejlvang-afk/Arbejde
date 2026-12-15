# Arbejdsplaner, særlige perioder og dansk OCR i 3.5.3

## Planlæg flere uger

Åbn **Importér vagtplan → Planlæg periode**. Giv perioden et navn, vælg job og angiv første og sidste dato. Du kan vælge op til 93 sammenhængende kalenderdage pr. gang. Lad både start og slut være tomme, hvis du endnu ikke kender arbejdstiden. En ubetalt pause angives i hele minutter og kræver en kendt vagt.

Vælg **Gennemgå alle datoer**. Hver dato viser ugenummer og kalenderens klassifikation. Perioden starter med jobbets arbejdsordning. Vælg 3, 4 eller 5 dage pr. dato. Kontrollér weekender og helligdage, og vælg, hvilke dage der er arbejdsdage, almindelige fridage eller ugentlige fridage. Du kan springe en dato over. En konflikt med eksisterende arbejde, fravær eller en overlappende plan blokerer gemning af perioden. Ret tidspunktet eller spring datoen over. Systemet kontrollerer også nattevagter, der går ind i en anden dag.

**Gem planer** lægger særskilte planer med fælles navn i kalenderen. Du kan rette en dag ad gangen. Kun en registrering tæller som faktisk arbejde. En planlagt ugentlig fridag kan ændre lønberegningen for efterfølgende registreret arbejde på den normale arbejdsdato.

## Flyttede tømninger uden en endelig arbejdsplan

Vælg **Importér vagtplan → Flyttede tømninger (JSON)** og gennemgå tømmedatoerne. En meddelelse til borgere er en kalenderoplysning. Den beskriver hverken chauffør, vogn, arbejdsordning eller arbejdstid. Alle datoer er fravalgt ved åbning. Vælg **Vis flyttet tømning** for hver dato du vil se i kalenderen. Tømningerne gemmes med `kind: "unassigned"` og uden arbejdstider. Der opstår ingen løn, personlig vagt eller manglende arbejdsregistrering. En note om fx lige og ulige uger ændrer ingen ruter.

Kalenderen bruger den nye tømmedato. Den oprindelige dato gemmes særskilt i `originalCollectionDate`. Den indgår aldrig som arbejdsdato eller normaldato for løn. Når køreplanen foreligger, kan du oprette en separat arbejdsplan og eventuelt angive den oprindelige tømmedato under **Planlæg periode**.

Følgende syntetiske eksempel viser det særskilte importformat. `weekday` er den oplyste ugedag for den nye dato, mandag er 1 og søndag er 7.

```json
{
  "format": "collection-proposals-v1",
  "title": "Fiktiv tømmeplan",
  "note": "Kun kalenderoplysninger",
  "rows": [
    {"originalCollectionDate":"2028-03-06","date":"2028-03-04","weekday":6}
  ]
}
```

Hver fil må indeholde op til 93 rækker og fylde højst 128 KB. Ved en ugyldig dato, forkert ugedag, forskydning over 31 dage eller `requiresClarification: true` vises en advarsel. Den nye dato er tom, også hvis der er angivet en `suggestedDate`. En valgfri `sourceText` viser den oprindelige formulering. Spring rækken over, indtil kilden er bekræftet. Du skal derefter indtaste datoen og aktivt bekræfte den. Datoen skal passe til ugedagen og ligge inden for 31 dage af den oprindelige dato. Dette er en kontrol ved import af korte omlægninger.

## Importér og kontrollér en arbejdsplan

1. Vælg højst to PDF-filer på hver op til 20 MB og 30 sider. Appen læser PDF-tekst, udfyldte felter og placerede ord. Den kan læse flere tabeller pr. side og flere uger i én fil.
2. Vælg dansk OCR på sider uden tekst, OCR på alle sider eller kun PDF-tekst. Brug alle sider, hvis en scanning har et mangelfuldt tekstlag. Lokal læsning kan afbrydes. En fil har en tidsgrænse på to minutter, så opdel om nødvendigt store scanninger.
3. Vælg job og person eller vogn. Kontrollér datoer og navne mod originalen. Vælg selv usikre rækker og godkend kontrollen. Uklare kolonner, OCR og stavevarianter kræver kontrol. Manglende datoer skal rettes manuelt.
4. Vælg **Kontrollér / ret** for at rette en række. En tydelig tidsangivelse i en celle kan foreslås. Et forslag er en plantid. Hvis tiderne mangler, kan du selv vælge standardtider eller gemme en heldagsplan. Tjek, om en rækkeetiket betegner en vogn eller et arbejdssted. Importen opfinder ingen tur.
5. Gennemgå dubletter og konflikter. Erstatning kræver en aktiv beslutning og gælder kun overlappende, enkeltstående PDF-planer. Manuelle planer, gentagelser og faktiske registreringer er beskyttet.

### Hvad en tabel skal indeholde

Der kræves mindst to genkendelige ugedagsoverskrifter i kronologisk rækkefølge, en særskilt rækkeetiket til venstre og indhold i kolonnerne under overskrifterne. Danske ugedage og trebogstavsforkortelser understøttes. Lørdag og søndag har egne kolonner. Uge og ISO-år læses fra hver tabel. For første tabel bruges ved behov dine oplysninger eller filnavnet. Ved tydelig overgang fra uge 52 eller 53 til uge 1 kan det næste år foreslås til kontrol. En senere tabel uden ugenummer får ingen automatisk dato. En utydelig, skæv eller sammenflettet tabel kan give forkerte eller manglende rækker. Kontrollér også antallet mod originalen. Scan helst direkte og i god opløsning.

I 3.5.2 blev to syntetiske uger med lørdags- og søndagskolonner begge tolket som den første uge, og de to weekendnavne stod samlet på fredagen. Testene i 3.5.3 kontrollerer nu særskilte navne og korrekte datoer fra uge 51 til uge 1.

## Lokal dokumentlæsning

PDF.js og OCR-kernen kører lokalt. Appens service worker henter de offentlige programfiler og den danske model ved installation. Vent på færdig installation før offlinebrug. Brug den installerede app eller HTTPS eller localhost. Åbning direkte fra filsystemet understøttes ikke.

En særskilt worker behandler ét dokument ad gangen. Den bruger WebAssembly og et midlertidigt filsystem i hukommelsen. Scannede sider rasteriseres med højst ca. syv megapixel. Den lokale udviklingsserver tillader WebAssembly-kompilering i OCR-workerens sikkerhedspolitik. Der bruges ingen ekstern OCR-tjeneste eller ekstern sprogmodel ved læsning. Hverken originalen eller sidebillederne gemmes som en del af appdata. Godkendte kalenderplaner kan indeholde bl.a. bemanding, filnavn, kildehenvisning og fingeraftryk. Behandl derfor også eksporter og sikkerhedskopier som private. Godkendte appdata kan synkroniseres ved kontobrug.

Den samme læser anvendes til lønsedler. Brugeren skal altid kontrollere OCR-resultater, også når teksten ser korrekt ud. En ukendt lønart kræver manuel afklaring. En PDF ændrer ikke i sig selv de registrerede timer.

### Afhængigheder

- [Tesseract.js-core](https://github.com/naptha/tesseract.js-core) 7.0.0, LSTM-udgaven uden krav om SIMD. De to uændrede filer `tesseract-core-lstm.js` og `tesseract-core-lstm.wasm` ligger i `assets/ocr`.
- [Tesseract tessdata_fast, dansk](https://github.com/tesseract-ocr/tessdata_fast/blob/87416418657359cb625c412a48b6e1d6d41c29bd/dan.traineddata) med SHA-256 `acb1fd074487a31d1294fcdfd7d7c673467ffd8aeacb2ccd61ebcbf04eb4e2fa`.
- Begge leveres under [Apache License 2.0](assets/ocr/LICENSE). Den samlede tilføjelse af sprogmodel og kerne er ca. 5,5 MB. Ingen ekstra bibliotekspakke behøves ved opstart.

## Gentag prøverne

`node --test schedule-353.test.js schedule-parser.test.js schedule-domain.test.js pdf-reader.test.js ui-handlers.test.js` afprøver bl.a. tabelplacering, årsskifte, tekstbaseret PDF, stavevarianter, arbejdsskift og godkendelser med syntetiske data.

`node schedule-ocr.check.mjs` bruger Playwright og Chromium i en isoleret profil. Playwright er en frivillig testafhængighed. Angiv om nødvendigt browserstien i miljøvariablen `EDGE_PATH`. Testen starter en lokal server på port 47172, blokerer eksterne forespørgsler og genererer fiktive PDF-filer i hukommelsen.
