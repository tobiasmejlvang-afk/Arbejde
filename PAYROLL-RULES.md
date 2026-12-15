# Lønregler · motor 3.5.3

## Beslutningsrækkefølge

1. `calculateAll` i `domain.js` sorterer et jobs registreringer, samler normaldatoer og fordeler normale minutter, akkordgaranti og overarbejde. Uge og dag vurderes inden rapportfilteret. Hver plan, prognose og aktiv timer er adskilt fra gemte arbejdsregistreringer.
2. `calendar.js` benytter UTC-datoer, ISO-ugeår og gregoriansk påskeberegning. Påskedag, pinsedag og øvrige navngivne helligdage klassificeres uanset ugedag. Store bededag er med til og med 2023 efter [lov nr. 270 af 6. marts 2023](https://www.retsinformation.dk/eli/lta/2023/270). 1. maj, grundlovsdag, juleaften og nytårsaften er mærkedage. Eventuel ATL-særbetaling besluttes i tidsfordelingen. En lokal kalenderdag kan være aftalefri eller blot mærket.
3. En godkendt ændring træder i kraft fra og med valgt dato. Slutdato er inklusive. Der ændres ingen timer ved aktivering. `effectiveJob` genskaber først tidligere kontraktfelter fra ændringshistorikken. Derefter lægges godkendte regelsæt på i datoorden. Et fast beløb lægges til den hidtidige sats, en procentvis ændring skalerer satsen og en ny sats erstatter den. En ændring på ét procentpoint i en opsparing er en fast ændring på 1. Godkendte ændringer af samme felt samme dag afvises. Ophør af en tidsbegrænset regulering fjerner dens indflydelse på senere beregninger.
4. Nye versioner tilhører kun det valgte job. En kilde, dato, aftaletype og godkendelse er adskilte oplysninger. Kilde verificeret er en erklæring om dokumentation. Software kan ikke afgøre, om en generel bestemmelse gælder for en bestemt kontrakt. Et forslag er inaktivt. Ændringer før godkendelsesdagen kræver særskilt valg om tilbagevirkende kraft. Se efterbetaling sammenligner samme registreringer med og uden den valgte ændring. Det er en beregnet forskel, som aldrig bogføres automatisk.
5. `classifySegments` og `payment` i `payroll.js` bruger de fordelte minutter direkte. Der skæres ved midnat, kendte pauser, satsgrænser og aftalte tidsrum. Ved nattevagt over satsdato ændres timeløn, overtid og opsparingsgrundlag for de respektive kalenderdele. Forklaringen får samme resultatobjekt som lønvisningen. Simulatoren og prognosen opbygger midlertidige arbejdsregistreringer i hukommelsen.
6. `summarize` summerer afrundede lønarter i hele øre. Registreringstider og pauser føres i minutter. 12,33 timer bevares som 739,8 minutter, og ældre brøkdele af minutter bevares. Beregningen bruger JavaScript-tal med afrunding til nærmeste øre pr. registrering og lønart ved samme satser. Et egentligt satsskift opdeler afrundingen. Ved en halv øre afrundes positive beløb op. Forklaringens enkelte linjer kan derfor afvige med en øre fra en samlet lønart. Ingen total beregnes ved at lægge allerede afrundede timetal sammen.

## Grundbetaling og tillæg

Grundløn for overtid indgår én gang. Ved tillæg lægges det valgte tillæg til grundlønnen. Ved fuld sats trækkes grundlønnen fra i visningen af tillægsdelen. Hvis en påkrævet sats mangler, er beløbet foreløbigt.

| Valg | Virkning |
|---|---|
| Fast pr. time | Beløb gange de omfattede timer |
| Samlet timeløn | Kun forskellen over grundlønnen er tillæg |
| Procent eller faktor | Valgt grundlag gange procenten eller den del af faktoren over 1 |
| Sats 1 eller 2 | Bruger tillægsdelen af den effektive overtidssats |
| Fast pr. dag | Én gang pr. regel, job og kalenderdato |
| Styktillæg | Ekstra beløb pr. indtastet tømning på en hel vagt. En datoafhængig nattevagt markeres til manuel afstemning |
| Minimum | Supplerer op til mindst det aftalte timetal til grundsats. Et dagsminimum deles mellem delvagter. Tilkald kræver en udtrykkelig markering |

**Kombinér** lægger den valgte lønart til. **Højeste** sammenligner de konkurrerende timesatser med det eksisterende overtidstillæg. **Erstat** vælger reglen med højest prioritet og dernæst højeste beløb. Den erstatter overtidstillæg og øvrige konkurrerende timesatser. Kun kombinerbare tillæg med højere prioritet bevares. Fast dagsbetaling sammenlignes med andre dagsbeløb. Minimum vurderes særskilt. Regler med sluttid før start løber over midnat. Datoens klassifikation følger de faktiske intervaller.

Ved arbejdsfri helligdag registreres fri eller feriefridag på helligdagen. En timebaseret særbetaling kræver et eksplicit timegrundlag, mens et dagsbeløb kan angives direkte. Der skabes ingen udført arbejdstid. Ubetalte pauser uden tidspunkt fordeles konservativt efter [RULES.md](RULES.md). Tidsbestemte tillæg kontrolleres manuelt ved ukendt pauseplacering.

## Opsparing, kontrol og kildegrænser

Frivalg og ferie kan have hvert sit grundlag. Egen og arbejdsgivers pension, SH og øvrig opsparing kan også beregnes af brutto inklusive optjent ferie og frivalg. Vælg SH inkluderet ved samlet ordning. Kontoens bevægelse er optjening plus regulering minus udbetaling. Eventuel åbningssaldo kan angives som en dateret regulering. Pension omfatter kun bidrag. Arbejdsgiverbetalt værdi medtager brutto, arbejdsgivers pension og separate opsparinger. Egen pension ligger i bruttolønnen.

Lønkontrol sammenligner hele optjeningsperioder for ét job. Den bruger normale betalte timer inklusive overtidens grundtimer og viser sygelønnede timer særskilt. Overlappende lønsedler kræver manuel afstemning. Bruttokorrektioner i kontrol påvirker ikke arbejdstimer eller beregnet bruttoløn i oversigten. Faktisk udbetalt netto står separat. Der foretages ingen skatteberegning.

Kilder, paragraffer og satser for den generelle aftale fremgår af [ATL og renovation](ATL-2027-2028.md). Individuel dokumentation, underskrevne bilag, lønsedler og personlige planer hører ikke hjemme i et offentligt repository.
