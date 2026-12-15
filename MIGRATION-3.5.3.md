# Opgradering og gendannelse · 3.5.3

## Før opgradering

1. Afslut og gem arbejdsdagen, gem åbne formularer og luk de andre faner med Arbejde.
2. Åbn **Indstillinger → Sikkerhedskopi**. Hent en JSON-kopi af hvert arbejdsrum på de enheder, hvor du har ændringer. Opbevar filen privat.
3. Behold appens browserprofil og lokale lager. JSON indeholder fotohenvisninger. Billedfiler i IndexedDB og den aktive timer ligger separat. Behold de oprindelige billeder og kontrollér eventuel fotosynkronisering.
4. Åbn den godkendte udgave på samme webadresse som før. En lokal testkopi på en anden adresse har sit eget lager. Brug kun fiktive testdata.

## Hvad appen gør

Den lokale nøgle er fortsat `arbejde.data.v1` med et separat suffiks for hvert kontoarbejdsrum. Ved indlæsning godkendes kun kendte felter, datatyper og referencer. En tidligere sikkerhedskopi uden `schemaVersion` konverteres i hukommelsen, og det nye dokument valideres igen. Før det erstatter de gamle data, gemmer appen den oprindelige JSON-streng uændret under arbejdsrummets egen nøgle med suffikset `.before-3.5.3`. Appen læser kopien tilbage og kontrollerer både indholdet og at ingen anden fane i mellemtiden har ændret arbejdsrummet.

Formatet har fortsat `version: 1`. Markøren `schemaVersion: 353` forhindrer gentagen konvertering. På en ny enhed migreres en tilsvarende skyversion i hukommelsen inden sammenligning. Samme indhold udløser ingen tilbageskrivning til skyen alene på grund af versionsmarkøren.

- Et eksisterende felt med sats 2-minutter, også præcis 0, bevares som manuel fordeling. Kontroller ældre nulværdier i registreringen. Et bevidst nul kan ikke skelnes fra en gammel tastefejl.
- I 3.5.2 kunne en forsinket vagt begynde på en anden dato end den normale arbejdsdato, selv om der allerede var registreret fravær på normaldatoen. Hvis tiderne ikke overlapper, bevares begge poster med en henvisning til den oprindelige fraværspost (`legacyAbsenceId`). Kontrollér advarslen i **Løn → Beregning**. Der træffes ingen automatisk beslutning om hvilken registrering der er korrekt. Nye konflikter afvises.
- En tidligere gemt fridagsmarkering på arbejde bevares. Kontroller især gamle nattevagter, hvor en tidligere formular kan have medtaget startdatoens fridag. Der ændres ingen historiske klokkeslæt eller satser ved konverteringen.
- Kildevarighed, vagt-id, timernøgle, planer, ruter, register, lønsedler, profilvalg, aftaler og eksisterende synkroniseringsmetadata bevares. Beregnede visninger kan ændres ved dokumenterede fejlrettelser.
- Nye fotos indekseres med arbejdsrummets nøgle og billed-id. Et billede med det tidligere, fælles id kan hentes lokalt, når før-kopien for det pågældende arbejdsrum har samme id, størrelse og billedtype. Den oprindelige fil slettes ikke. Kun udtrykkelig kopiering til en konto overfører lokale fotos til det nye arbejdsrum.

Ugyldige eller ukendte dokumenter kan ikke gemmes som almindelige rettelser. Hvis lageret er fuldt eller utilgængeligt, stopper opgraderingen. Hent en sikkerhedskopi, frigør plads uden at rydde appens data og åbn appen igen. Der skal være plads til både data og før-kopi. Pas på med private browservinduer, der ikke bevarer data ved lukning.

## Kopier og konflikter

**Indstillinger → Lokale gendannelseskopier** viser tilgængelige kopier af det aktuelle arbejdsrum. Vælg den relevante version, og hent den før import. Før-kopien beholdes. De to øvrige pladser gemmer hver den seneste erstatning.

| Kopi | Indhold |
|---|---|
| Før 3.5.3 | Oprindelig lokal JSON fra før konvertering |
| Før seneste erstatning | Tidligere lokalt indhold før en godkendt import, kopiering eller valg af kontoversion |
| Konto før konfliktvalg | Kontoversionen inden enhedens version vælges ved konflikt |

En uventet bortfaldet eller ældre skyrevision udløser en blokering. Når både lokal og anden enhed har ændringer, kræver synkronisering et valg. Hent først begge kopier, sammenhold data og vælg derefter i **Indstillinger → Login og synkronisering**. Der foretages ingen automatisk sammenfletning af ændrede lønregler. Ved endnu en ændring under bekræftelsen kontrolleres konflikten igen. Lokale kontroller mindsker risikoen for samtidige skrivninger, men localStorage understøtter ingen atomar transaktion på tværs af faner. Brug én redigeringsfane ad gangen.

## Gendan data og tidligere version

1. Gem først en ny kopi af de aktuelle data. Hent også den oprindelige fil fra en eventuel fejlmeddelelse. Beskadiget JSON kan kræve manuel reparation.
2. Afslut timeren og demovisningen. Vælg **Indstillinger → Importér kopi**. Kontrollér antal jobs, planer og arbejdsdage før bekræftelsen. Import erstatter hele arbejdsrummet. På en tilknyttet konto kan ændringen blive synkroniseret videre.
3. Kontrollér stikprøver af ældre lønperioder, nattevagter, fridagsmarkeringer, fotos og timetal. En gyldig 3.5.2-kopi kan også importeres direkte i 3.5.3.
4. Skal programmet rulles tilbage, behold 3.5.3 og hent kopier af alle ændringer først. Åbn en separat lokal kopi af [3.5.2](https://github.com/tobiasmejlvang-afk/Arbejde/tree/b4b1977ee22326455db8604fa2b517c269f4cc90) på en anden lokal port uden login. Importér kun før-kopien fra 3.5.2. Ældre kode kender ikke de nye felter. Senere ændringer skal afstemmes særskilt. Undgå at åbne ældre kode mod en opgraderet konto.

## Offline og drift

Ved første åbning kræves forbindelse til at hente hele appen og dansk OCR. En ventende opdatering viser **Opdatér og genindlæs**. En åben formular, ikke-gemte indtastninger, en igangværende eller stoppet timer, en lagringsfejl eller en anden fane kan forhindre opdateringen. **Senere** lader den nuværende fane fortsætte. Ved skift fra 3.5.2 skal alle gamle faner og appvinduer lukkes efter gemning, da den ældre kode ikke har det nye opdateringspanel.

På andre adresser end den normale udgivelsesadresse er kontoforbindelsen som udgangspunkt deaktiveret og kræver et aktivt valg. Med `?offlineTest=1` kan den ikke aktiveres. Brug et separat browsermiljø og blokér eksterne forespørgsler under test. Hverken installation eller migrering kræver SQL-kørsel. [Den statiske Supabase-gennemgang](supabase/README.md) beskriver adskillelse og begrænsninger. Produktionsopsætningen er ikke læst eller ændret.
