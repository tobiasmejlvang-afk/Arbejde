# Beregningsprincipper

## Præciseringer i 3.5.7

- Personlige fridage fra kalender og PDF følger samme filter som Mine planer. Et udtrykkeligt valg på vagten har fortsat forrang.
- Ved flere planintervaller samme dag bruges faktisk start og fælles dagsnorm som forslag. En delt vagt kan også registreres med et fælles fast tidsrum. Ved en plan uden egen ordning foreslås profilen på arbejdsdatoen.
- Dagsbeløb under Højeste sammenlignes på tværs af hele den faktiske kalenderdato. Minimum ved tilkald opfyldes før det samlede minimum pr. normaldato. Se [beregningsrækkefølgen](PAYROLL-RULES.md).
- En vurdering i Kontrolcenter må ikke i sig selv gøre et uafklaret skøn endeligt. Historiske regler og kontrol af faktiske satsperioder følger deres egne datoer.

Dette dokument beskriver appens produktregler. Det er en registrering af de oplyste kontraktprincipper og valgte indstillinger, ikke juridisk rådgivning eller en fortolkning af en overenskomst.

## Tid

- En arbejdsuge løber mandag–søndag og identificeres med ISO-ugenummer og ISO-ugeår. Nytår kan derfor tilhøre det foregående eller næste ugeår.
- Arbejdstid er forskellen mellem start og slut. En sluttid før start regnes som arbejde over midnat til næste kalenderdag.
- Klokkeslæt registreres i hele minutter. Kontraktnormer og ældre pauser kan indeholde brøkdele af minutter. Lønbeløb summeres i hele øre. 12,33 timer svarer til 12 timer, 19 minutter og 48 sekunder.
- Flere arbejdsregistreringer på samme normale arbejdsdato tæller som én arbejdsdag, og den daglige akkordgaranti tildeles kun én gang. Dagene vurderes kronologisk i ugen.
- En ekstra tømning eller anden opgave er en del af vagtens start/slut-tid. Den lægges ikke igen oven i arbejdstiden. Angiv hele vagtens faktiske tidsrum.

## Arbejdsordninger

| Ordning | Normaldage pr. uge | Daglig grænse | Betaling under grænsen |
| --- | --- | --- | --- |
| 3-dages akkord | 3 | 12,33 timer | Daglig akkordgaranti på 12,33 timer |
| 4-dages akkord | 4 | 9,25 timer | Daglig akkordgaranti på 9,25 timer |
| 5-dages timeløn | 5 | Mandag–torsdag 7,4 timer, fredag 7,0 timer | Kun faktisk arbejdstid |

På normale arbejdsdage er faktisk arbejdstid over dagsgrænsen overarbejde. Ved 3- og 4-dages akkord er alle faktiske arbejdstimer på efterfølgende arbejdsdage i samme uge overarbejde. Lørdag og søndag i 5-dagesordningen behandles som overarbejde. Fravær og planer opretter ikke i sig selv faktisk arbejdstid eller en akkordgaranti.

De angivne standarder giver henholdsvis **36,99**, **37,00** og **36,60** normale timer om ugen. Jobbet kan indstilles med egne dagsnormer for mandag–torsdag og fredag i 5-dagesordningen. En norm på 7,5 timer mandag–torsdag og 7 timer fredag giver 37 timer. Valget bruges også ved en enkelt arbejdsregistrering med 5-dages uge på et job, som normalt har en anden ordning. Ældre jobs uden egne dagsnormer anvender standarderne i tabellen.

Ordninger og satser tilhører det valgte job. Registreringer fra forskellige jobs skal vurderes efter deres egne kontraktindstillinger. Rettelser i en registrerings dato, job, tid eller arbejdsordning kan ændre ugefordelingen og dermed andre registreringers beregnede overarbejde.

## Ekstra tømninger og andet arbejde

Begge opgavetyper gemmer tidsforbrug og de tilknyttede driftsoplysninger. Tidsforbruget indgår i vagtens allerede registrerede arbejdstid. Et markering af **med overarbejdsbetaling** omklassificerer den angivne tid til betalt overarbejde; den opretter ikke ekstra timer og giver ikke dobbeltbetaling for tid, der allerede er over dagsgrænsen. Markering af **uden overarbejdsbetaling** tilføjer ingen særskilt overarbejdsbetaling. Dagsgrænsens almindelige overarbejde beregnes fortsat efter ordningen.

Ekstratid kan samlet ikke overstige vagtens faktiske tid. Hvis noget arbejde foregår efter den oprindelige sluttid, skal vagten forlænges. Kørsel fra/til, adresser og containere er driftsoplysninger; de genererer ikke selv kilometerpenge, minuttillæg eller andre satser.

## Løn og kontraktoplysninger

- Alle beløb er **estimeret brutto**, før skat, ATP og andre fradrag.
- Overarbejdssatser kan gemmes som tillæg oven i normaltimelønnen eller som fulde timesatser. Jobbets valg angiver betydningen af begge satser. Ældre jobs uden dette valg bruger fortsat fulde timesatser. Ved tillæg medregnes normaltimelønnen én gang for hver overarbejdstime. Ved manuel fordeling angives hele minutter på sats 2 i registreringen. Appen fordeler højst den beregnede overarbejdstid til sats 2 og bruger sats 1 til resten. Hvis en anvendt sats mangler, er lønestimatet ufuldstændigt.
- Ved fast aftalt mødetid gemmes normal dato, start og slut på arbejdsregistreringen. ATL-fordelingen bruger timen før normal start og de første tre timer efter normal slut som sats 1, derefter sats 2. Jobbets eller planens normale tider foreslås ved nye registreringer. Valget efter dagsnorm er en særskilt beregning fra faktisk start og vises tydeligt i registreringen.
- Overarbejde på en ugentlig hverdagsfridag kan bruge sats 2 fra første time eller først tre timer på sats 1 og derefter sats 2, efter jobbets valgte aftale. Uden et valgt fridagsprincip eller en manuel fordeling markeres satsfordelingen til kontrol. Søndage og helligdage bruger den højeste ATL-sats. Lokalaftalens fordeling og eventuelle regler om minimumsbetaling ved tilkald skal vurderes særskilt.
- Nye arbejdsregistreringer kræver kun faktisk start, slut og pause. Normal arbejdstid regnes fra arbejdsdagens faktiske start, indtil den valgte ordnings dagsgrænse er opbrugt. Ubetalte pauser og mellemrum mellem delte vagter tæller ikke som arbejdstid. Vagter på samme normale arbejdsdato deler dagsgrænsen og én eventuel akkordgaranti.
- Ved **ATL · beregning fra faktisk start** bruger de første tre overarbejdstimer sats 1, hvorefter yderligere arbejdstid bruger sats 2. Delte vagter fortsætter fordelingen fra tidligere arbejde samme dag. Søndage, helligdage og særlige tidsrum beholder appens særskilte ATL-regler. Minutter uden en sikker sats markeres til kontrol.
- En angivet ubetalt pause trækkes fra det tidsrum, pausen ligger i, og forskyder grænserne efter behov, så pausen ikke forbruger normale eller overarbejdstimer. Hvis kun pausens længde er angivet og vagten rammer flere satser, trækkes pausen fra de højeste satser først, og appen beder om kontrol.
- Tidligere registreringer beholder deres gemte beregningsgrundlag. En udtrykkeligt godkendt ændring med tilbagevirkende kraft kan ændre lønnen. Historiske ATL-registreringer med normal dato, start og slut bruger fortsat disse tider. Ændringer i jobbets standardtider ændrer ikke tidligere registreringer.
- Ukendte satser sættes til 0. Indtast satserne fra kontrakten, før løn-estimatet bruges.
- Akkordgaranti er betalt normaltid. Registrerede faktiske timer og betalte timer kan være forskellige.
- Pension og frivalgsopsparing vises ud fra de gemte satser som særskilte estimater. Jobbet kan bruge bruttoløn alene eller bruttoløn med ferie- og frivalgsopsparing som pensionsgrundlag. Arbejdsgiverpension er ikke kontant lønudbetaling. Kontrollér beregningsgrundlag og satser mod kontrakten.
- Lønperioder og udbetalingsdatoer følger jobbets indstillinger. Visninger filtrerer efter den valgte dato eller periode. En beregning kan bruge andre dage i samme uge til korrekt afgørelse af ekstra arbejdsdage.
- Et job kan gemme oplysninger om ansættelse, ferie og sygdom. Appen opfinder ikke feriesaldi, optjening, sygeløn eller overenskomstbestemte rettigheder.
- En importeret lønprofil opdaterer de valgte kontraktfelter på et eksisterende job efter gennemgang og valg af gyldighed. En eventuel note om en opgjort saldo gemmes som kontraktnote.
- Sygdom vises med registrerede dage, planlagte timer og beregnet sygeløn for den valgte periode. En planlagt ugentlig fridag giver ingen beregnet sygeløn. Periodens sygdom på en lønseddel gemmes særskilt fra registreringerne. En årssaldo overføres ikke til en enkelt lønperiode.
- Lønudbetalinger gemmes med job, optjeningsperiode, løndag, ferieberettiget løn og faktisk nettoudbetaling. Beløb kopieres fra lønsedlen med de opgjorte øre. I lønperiodevisningen matches optjeningsperiodens datoer. I månedsvisningen vises udbetalinger med løndag i måneden. Nettobeløbet og opsparingsudbetalinger kan ikke beregnes ud fra arbejdstid alene. Importerede udbetalinger gennemgås før gemning, og dubletter samt konflikter kontrolleres.

## Fravær, planer og rettelser

Sygdom, anden fraværsdag, fridag, ferie og feriefridag registreres særskilt. De indgår i kalenderen og fraværsoversigten. En fraværsdag er ikke en faktisk arbejdet dag. Uden en udtrykkeligt konfigureret betalingsregel giver den ikke automatisk løn, akkord eller overarbejde.

Arbejdsplaner er forventninger. De tæller først som faktisk arbejde, når en arbejdsregistrering er oprettet. Lønningsdage i kalenderen er baseret på de gemte jobindstillinger og er vejledende.

En arbejdsplan kan angive **Ugentlig fridag**, også som gentagelse på udvalgte ugedage. Kalenderen har et hurtigt valg for en enkelt fridag i en 3- eller 4-dages uge. Fridagsplanen indgår direkte i beregningen af faktisk arbejde på dagen. Alle faktiske arbejdstimer efter pause er overarbejde, og dagen bruger ingen akkordgaranti eller normal arbejdsdag. En tidligere gemt fridagsregistrering kan erstattes med arbejde via et udtrykkeligt valg i formularen.

En tur kan gemmes i Ruteplan sammen med arbejdsregistreringen. Ruten indeholder navn, ugedag, ugevalg, vogn, affaldstyper og tømninger. Arbejdsregistrering og rute valideres og gemmes samlet. En rute med samme navn, ugedag og ugevalg skal redigeres i Ruteplan.

Registreringer kan redigeres og slettes. Overblik, kalender og arbejdsliste bruger samme lokale datasæt og genberegnes efter rettelser. Eksporter en JSON-sikkerhedskopi inden større ændringer. Der findes ingen serverhistorik eller automatisk gendannelse fra skyen.

## Præciseringer fra 3.5.3

1. **Arbejdsdato.** Ved fast normal arbejdstid efter ATL er en gyldig normaldato med normal start og slut afgørende for uge, dagsnorm, det ene garantitillæg og planlagt ugentlig fri. Ellers benyttes vagtens startdato. Arbejde på en mandag med faktisk start søndag arver derfor ikke søndagens ugefri. Flere delvagter deler samme normale arbejdsdato. En selvvalgt markering af arbejde på en fridag eller på en normaldag går forud for planens ugentlige mærke. Søndags- og helligdagssatser vurderes særskilt.
2. **Kalendertid.** Vagtens faktiske minutter fordeles på deres kalenderdatoer. En nattevagt kan både tilhøre mandagens uge og have søndagstillæg før midnat. En enkelt lagret registrering hører i rapporter fortsat til perioden for startdatoen. Skiftende satser, fradrag og opsparinger inde i vagten beregnes efter datoen for det enkelte tidsrum. Garantien henføres til normaldatoen. Ved anden praksis på lønsedlen skal periodeskift afstemmes manuelt.
3. **Eksempel med usikker tid.** Søndag kl. 23 til mandag kl. 12 ved fast mødetid mandag kl. 06 og normal slut kl. 15.15 giver uden pause én time søndag på sats 2, en time fra 05 til 06 på sats 1 og seks timers faktisk normaltid. Ved firedages akkord tilkommer 3,25 timers garanti. Tiden fra 00 til 05 har ikke en entydigt dokumenteret sats i denne situation. Den hidtidige motor viser disse fem timer foreløbigt på sats 1 med advarsel. Afklar dem lokalt før afstemning.
4. **Manuelle valg.** Automatisk ignorerer indtastede manuelle minutter. Manuel fordeling kræver et udfyldt antal minutter, hvor et udtrykkeligt nul er gyldigt. En ældre registrering med gemt nul bevares som manuel. Ret en gammel utilsigtet nulværdi ved aktivt at vælge automatisk igen.
5. **Pauser og kilder.** Betalt pause medregnes i den lønnede varighed. Ubetalt pause trækkes fra én gang. Flere placerede pauser må ikke overlappe. Timemap-registreret nettotid er autoritativ ved uændrede tider. Ændring af dato, job, start, slut eller pause frigør kildevarigheden. Vogn og tur stammer fra plan eller faktisk registrering.
6. **Plan versus tømning.** En flyttet tømmedag beskriver et forhold for borgerne. Den oprindelige tømmedag er aldrig normal arbejdsdato i lønmotoren. En ubemandet kalenderoplysning må ikke medføre prognose, løn, ugefri, forventet fremmøde eller automatisk skift af ruteuger.
7. **Profil og tillæg.** Se [motorens beregningsrækkefølge](PAYROLL-RULES.md) for virkningstidspunkt, prioritet, tilkald, særlige dage og afrunding. Aftaleoversigten i [ATL-2027-2028.md](ATL-2027-2028.md) aktiverer ingen rettigheder.

## Uge 53 og flyttede løndage

Kalenderens ugenummer og ugeår følger ISO 8601. Uge 53 i 2026 løber fra mandag den 28. december til søndag den 3. januar 2027. Uge 1 begynder mandag den 4. januar.

En rute hver anden uge bevarer en afstand på 14 dage. En lige rute i 2026 følger uge 52 og dernæst uge 1 i 2027. En ulige rute følger uge 53 og dernæst uge 2. Den gemte indstilling fortolkes med 2026 som reference for fremskrivning. Tidligere år, uger med fast ugentlig kørsel og konkrete datoplaner omskrives ikke. Ved nye ruter omregnes det valgte ugeår til samme rytme.

14-dagesløn følger en fast optjeningsdato. Uge 53 kræver ingen ændring af ankeret. For et 14-dagesjob med NVF eller Lemvig Beton i navn eller arbejdsgiver og ordinær løn den 24. december 2026 er den forventede løndag den 23. december 2026. Det er en brugeroplyst engangsdato. Et manuelt valg på jobbet har forrang. Datoen ændrer hverken optjeningsperioden, senere løndage, satser, gemte lønsedler eller arbejdstimer. Andre job følger deres egne vilkår.
