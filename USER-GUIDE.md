# Arbejde · Tid & Løn 3.5.8

## Kørselsfradrag til SKAT

Åbn **Befordringsfradrag** fra hovedmenuen eller **Løn**. Indtast to adresser og vælg **Beregn afstand**, eller indtast km manuelt. Kontrollér bopælssatsen og åbn årets måneder for at fravælge dage uden kørsel. Under **Forskudsopgørelse** kan du angive forventede kørselsdage i alt for hver måned. **Kopiér beløb** giver årssummen i hele kroner.

Læs [eksempler, satser og brug af TastSelv](BEFORDRING.md). Kilometer og undtagelser gemmes kun på enheden. Notér dem før skift af enhed. Arbejdsregistreringer indgår som hidtil i appens sikkerhedskopi.

## Når noget ikke kan gemmes

Hvis en sletning mislykkes, bevarer appen oplysningerne. Kontrollér lagerplads og andre åbne faner, før du prøver igen. Hvis timeren kun ligger i hukommelsen, skal du holde fanen åben og sikre tiderne. Vend tilbage til samme arbejdsrum ved ufrivilligt kontoskift.

Under **Kontrolcenter** kan du ved behov bekræfte **Gendan kontrolstatus**. Den beskadigede historik gemmes separat, før kontrollen starter forfra. Det kræver ledig plads. Se [vejledningen til gendannelse](MIGRATION-3.5.7.md).

Vælg din egen chauffør eller vogn ved brug af fælles planer. En flyttet eller slettet plan kræver fornyet kontrol, når du stopper timeren. En vagt på samme dag som en anden plan skal tilknyttes den rigtige plan.

Hvis perioderne på to lønsedler overlapper, viser appen hver lønseddel for sig. Undersøg, om den ene er en korrektion. Ved foreløbig overtid bør du kontrollere satsfordelingen, selv når beløbene er ens.

## Når en vagt kræver kontrol

Vælg en dato i banneret på Overblik. **Vis beregning** viser, hvad lønnen bygger på. Brug **Ret fordeling** eller den viste rettelse, se forskellen før og efter, og vælg **Gem**. Annullering kasserer kladden.

**Godkend** kvitterer for præcis den viste afvigelse. Skriv eventuelt en bemærkning, og bekræft. Lønnen ændres kun ved en egentlig rettelse. Kritiske fejl kan markeres **Set** og kræver stadig en rettelse.

**Gennemgå senere** lader dig vælge frist. Tryk på skyderikonet og **Udskudte** for at finde dem igen. Åbn en kvittering under **Godkendte** og vælg **Fortryd godkendelse** for at genåbne. Læs [den fulde vejledning](KONTROLCENTER.md), også om [særskilt backup af historikken](REVIEW-STORAGE.md).

## Prøv pakken uden dine egne data

Pak ZIP-filen ud. Åbn en terminal i mappen med `package.json`. Brug Node.js 22.13 eller nyere og kør `node serve.mjs`. Åbn [den isolerede lokale udgave](http://127.0.0.1:4173/?offlineTest=1) i en separat browserprofil. Brug eksempeldata. Kontosynkronisering er slået fra med dette link. Afslut serveren med Ctrl+C.

Når den godkendte udgave er tilgængelig på din sædvanlige adresse, kan du installere den med Edge eller Chrome på Windows eller **Føj til startskærm → Installer** i Chrome på Android. Menunavnene kan variere. Vent på første indlæsning med forbindelse og prøv at genåbne appen offline. Genveje til en lokal testadresse bruger et andet lager end den normale app. Se [opdatering og gendannelse](REVIEW-STORAGE.md) før versionsskift.

## Registrér en arbejdsdag

1. Vælg job og korrekt arbejdsordning. Brug **Arbejdstid** til at starte timeren, sætte den på pause og genoptage. Efter stop gennemgår du dato, pauser, vogn og tur. Først når du gemmer, tæller vagten med i din løn.
2. Ved manuel registrering angiver du den faktiske startdato. Ved slut efter midnat angives det tidlige klokkeslæt som slut. Kontrollér korrektionen for **Urskift under vagten** ved sommer- og vintertid. Ved flere pauser angives start og varighed for hver. Markér kun betalt pause, hvis aftalen dækker den.
3. Ved aftalt arbejdstid angiver du også normal arbejdsdato, mødetid og sluttid. Hvis du møder søndag aften til mandagens vagt, vælger du mandag som normaldato. Kontrollér datoerne og dagens status i forhåndsvisningen. En aktuel ugefri i planen kan tilsidesættes manuelt.
4. Lad normalt fordelingen af overtid stå på automatisk. Vælg manuel fordeling for at angive præcis, hvor mange minutter der skal på sats 2, også hvis du bevidst ønsker nul. Læs advarslen ved afvigelse.
5. Under gentagelse vælger du slutdato og **Kun hverdage**, **Alle kalenderdage**, **Kun weekender**, **Kun planlagte arbejdsdage**, **Vælg ugedage** eller **Vælg datoer**. Kontrollér alle linjer og løs eventuelle konflikter inden gemning. Undlad at gentage en vagt, hvis tiderne er forskellige.

### Eksempel med juleindsamling

Brug **Importér vagtplan → Flyttede tømninger** til en JSON-fil med kommunens erstatningsdage. Markér kun afklarede rækker. En modstrid mellem årstal og ugedag kræver en rettet og bekræftet dato. Disse oplysninger angiver alene, hvornår borgernes beholdere tømmes.

Når den endelige køreplan foreligger, kan du importere PDF-filen eller oprette en særlig arbejdsperiode. Gennemgå medarbejdermatch, ugenumre, vagttider, ugefri og arbejdsordning. Se [vejledningen til arbejdsplaner](PLANER.md). Arbejde registreres særskilt. Hvis du faktisk har kørt samme tider 19.–23. december, giver **Alle kalenderdage** fem datoer. Brug kun denne registrering efter arbejdet.

## Uger og løn omkring årsskiftet

Kalenderen viser ugenummeret til venstre for hver række. Den 1.–3. januar 2027 hører stadig til uge 53 i 2026. Ruter med 14 dages mellemrum fortsætter automatisk. Ved oprettelse i **Ruteplan** vælger du det år, som lige eller ulige uge henviser til. Du behøver ikke bytte om på gemte ruter.

Se **Løn → Lønkalender → Lønningsdage**. Du kan se optjeningsperioden, ugen og den forventede udbetaling. For NVF-job med ordinær 14-dagesløn den 24. december 2026 viser appen 23. december. Jobbet genkendes på NVF eller Lemvig Beton i navn eller arbejdsgiver. Ved et andet jobnavn kan du vælge **Ret løndag** på den enkelte udbetaling. Du kan flytte dagen op til seks dage i hver retning uden at forskyde næste lønperiode. Vælg den ordinære dato for at tilbageføre en flytning.

## Vælg de rigtige aftaler

- **Job & kontrakt** indeholder grundvilkårene. Kontrollér især, om overtidssatser er tillæg eller fulde timelønninger. Brug en kendt optjeningsperiode fra lønsedlen til at indstille 14-dagesløn.
- Åbn **Løn → Lønregler & Aftaler** for jobbet. Under **Aftale og grundlag** kan du vælge beregningsgrundlag, fridagsregel og en individuel arbejdsordning. Vælg startdato, eventuel slutdato samt kilde. Du kan lade et forslag vente på godkendelse.
- Vælg **Tilføj lønregel** for fx søndag, forskudt tid, en lokal mærkedag eller tilkald. Vælg beløbstype, eventuelt tidsrum og samspil. Brug **Erstat** hvis en selvstændig timesats skal træde i stedet for det automatiske overtidstillæg. Se [regneprincipperne](PAYROLL-RULES.md). Minimum ved tilkald kræver, at vagten er markeret som tilkald.
- Ved arbejdsfri helligdag skal du registrere fri og have en godkendt regel. Ved betaling pr. time skal du angive grundlaget i timer. Kontrollér, om SH allerede indgår i frivalg. **Bogfør ændring** bruges til udbetalinger og korrektioner. En startsaldo kan registreres som regulering med dokumentationshenvisning.
- Vælg **Ny regulering** for et beløb, en relativ procentændring eller en ny sats. Hvis en opsparing går fra 10 til 11 procent, er ændringen ét procentpoint. Vælg enten en fast ændring på 1 eller en ny sats på 11. Kontrollér eksisterende kommende ændringer før godkendelse. Brug **Se efterbetaling** for at dokumentere en godkendt tilbagevirkende ændring.
- **Se ATL 2027** indeholder forslag. Godkend kun de lønarter, som gælder for dig. En generel grundsats kan være en del af en samlet timeløn. Kontrollér sammensætningen af frivalg, SH og pension særskilt. Se [dokumentation for satser](ATL-2027-2028.md).

## Kontrollér lønnen

1. Vælg job og optjeningsperiode i **Løn**. Åbn **Beregning → Hvorfor får jeg denne løn?** og fold dagen ud. Følg tidslinjen og se betalt tid, garantien ud over faktisk arbejde, tillæg og beregningsgrundlag.
2. Indtast lønsedlen under **Lønkontrol**, eller åbn en PDF. Gennemgå den læste tekst og alle beløb. Ved scanning kan du anvende lokal OCR. Sammenhold bruttoløn med samme lønbegreb og brug netto som særskilt oplysning. En tom lønart er ukendt. Et indtastet nul er et faktisk nul.
3. Gennemgå eventuelle afvigelser, gem den kontrollerede lønseddel og eksportér dokumentation ved behov. Bruttokorrektioner hører til på det relevante job og den relevante dato. Der ændres ingen timer ved import eller afstemning.
4. Se fremtidige ændringer og varsler i **Lønkalender**. Afprøv samme vagt med og uden godkendte ændringer i **Lønsimulator** eller vælg **Sammenlign 2026–2028**. Et interval omfatter alle kalenderdage. Tidligere arbejdsdage indgår kun som grundlag for ugens tælling. Scenarier forsvinder, når du forlader visningen.
5. **Lønassistent** viser kontrolpunkter og planlagt kontra udført arbejde. Automatisk viser de første lønadvarsler i overblikket. Spørg mig viser antallet. Manuel holder forslagene i assistenten. Ændringer kræver dit valg.

Under **Indstillinger → Teknisk kontrol → Quality Lab** findes status og tre fiktive kontrolberegninger. Den fulde udviklertest er beskrevet i [testrapporten](TEST-REPORT-3.5.6.md).
