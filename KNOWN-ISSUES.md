# Åbne spørgsmål og afgrænsninger · 3.5.8

## Befordringsfradrag

- Brug [vejledningen](BEFORDRING.md) og kontrollér afstand, bopæl, kørselsdage og eventuelle særforhold i TastSelv. Et opslag bruger dansk adresse med postnummer og husnummer og kan afvige fra din sædvanlige rute. Kortdækning, serverbelastning og net kan forhindre opslag. Indtast i så fald afstandene selv.
- Ét årligt satsvalg dækker ikke skift mellem almindeligt område og yderkommune i løbet af året. Appen har en fælles standardafstand for alle job og håndterer individuelle dagsafstande. Den beregner ikke særskilt bro- eller færgefradrag.
- Kørselsindstillinger ligger alene i enhedens browserlager. De er ikke omfattet af sky- eller sikkerhedskopiering. Fravalg er knyttet til datoen. Kontrollér dem ved ændrede arbejdsdatoer eller manuel gendannelse.

## Ved lagerfejl og versionsskift

- En timer, der ikke kan skrives til lageret, bevares i samme fane ved kontoskift. Tvangslukning eller manuel genindlæsning kan stadig miste ændringen, hvis lageret er fuldt.
- Genopbygning af offlinekopien kræver plads, internet og en komplet tilsvarende pakke. Er kun en ny version tilgængelig, skal appen gennemføre det normale versionsskift. Ryd ikke webstedsdata.
- En ældre kontrolhændelse kan mangle sin oprindelige type. Den vises uden typefilter. Gem en separat kontrolkopi inden nedgradering, da 3.5.6 kan afvise journaler med nye typefelter.
- Importerede planer filtreres efter den valgte chauffør eller, hvis denne mangler, standardvognen. Uden begge valg kan alle planer på jobbet indgå. Kontrollér valget inden afstemning.

## Kontrolcenter

- Kontroljournalen flyttes manuelt som en separat fil mellem enheder med samme arbejdsrum. Den almindelige synkronisering og en ældre klient kender ikke journalen. Ændringer, der både foretages og fortrydes på en ældre klient mellem to kontroller, kan ikke observeres. Se [lager og gendannelse](REVIEW-STORAGE.md).
- En udestående kontrol skaber ingen betalingsret. Ret den relevante registrering eller aftale, hvis beløbet er forkert. Den øvrige lønassistent kan stadig omtale et forhold, du allerede har kvitteret for.
- Visuel kontrol er foretaget med en rigtig browser og emulerede skærmstørrelser. Fysiske telefoner og tablets, S Pen, hjælpeprogrammer med tale og et åbent Android-tastatur er ikke efterprøvet. Der er ikke skrevet til en produktionskonto.

## Skal afklares før personlig anvendelse

- Der mangler en særskilt bekræftelse af lokale akkordnormer, tillæg, opsparingsgrundlag og den samlede personlige timeløn efter regulering. [Kildeoversigten](ATL-2027-2028.md) beskriver forskellen på dokumenterede satser og individuel anvendelse. Ingen automatisk 2028-stigning er lagt ind.
- Ved fast normal arbejdstid kan visse timer før aftalt mødetid være uafklarede. Eksemplet søndag 23.00 til mandag 12.00 med mødetid 06.00 har fem foreløbige timer fra midnat til 05.00. Se [RULES.md](RULES.md). Timer uden dokumenteret sats skal afstemmes før brug.
- Tidligere gemte nuller i manuel fordeling og tidligere gemte fridagsvalg kan være tilsigtede eller fejl. Migreringen lader dem stå. Gennemgå historiske nattevagter og arbejdsdage med nul på sats 2.
- En kommunal omlægning af tømninger siger intet om den enkeltes arbejdstid. Vent på den konkrete vagtplan, inden du godkender personlige vagter. Uafklarede datoer må ikke anvendes som erstatning for planen.

## Beregning og afstemning

- Tillæg pr. tømning anvender det indtastede antal på vagten. Modulet udleder ingen akkordpulje, lokal rutenorm, fordeling mellem medarbejdere eller timesatser ud fra en tømningskalender. Regler om minimum, en særskilt SH-konto og betaling på arbejdsfri helligdage skal vælges udtrykkeligt.
- Satser beregnes på de relevante dele af en nattevagt. Ved filtrering medregnes hele vagten under dens faktiske startdato. Arbejdsgivers anden periodisering kan kræve afstemning. Garantien følger normaldatoen. En pause uden placering kan ændre tidsbestemte tillæg. Kontrollér tidslinjen.
- Tidsregistrering forudsætter vagter under et døgn. Ved timerbrug bør enheden være sat til lokal dansk tid. Kontrollér især pauser og den gentagne time ved overgang til vintertid. Ved start eller slut i et tvetydigt tidsrum kræver prognosen manuel kontrol. Ældre normer, fx 12,33 timer, bevarer decimalerne.
- Lønkalenderens indkomstskøn holder timetallet konstant i 52 uger. Simulatoren kan vise vagter og opsparing med andre forudsætninger. Fremskrivning over flere år viderefører kendte vilkår efter deres gyldighed. Det er ingen garanti for en senere overenskomst.
- Lønkontrol er en bruttoafstemning. Kontrollér om feltet for ferieberettiget løn på en tidligere lønseddel svarer til samme lønbegreb. Der beregnes ingen skat, afkast eller nettoløn. Overlappende lønsedler kræver manuel afstemning.
- Lønassistentens tre valg styrer visning af forslag. Appen varsler ved visning på relevante dage. Ingen baggrundsbeskeder sendes, når appen er lukket. Ingen lønændringer godkendes af assistenten.

## Data, import og drift

- OCR er dansk og lokal. Skæve, støjfyldte, låste eller usædvanligt opbyggede PDF-filer kan kræve manuel indtastning. Kontrollér alle felter, især decimaler, årstal og personnavne. Ukendte og flertydige linjer kræver din gennemgang. Godkendte oplysninger kan indgå i kontosynkroniseringen.
- JSON-kopier indeholder fotohenvisninger. Selve billederne og en kørende timer ligger separat. Før-kopien kræver ekstra plads. Gem kun fra én fane ad gangen. Se [migrering og gendannelse](MIGRATION-3.5.3.md).
- Testene bruger fiktive data, lokale browserprofiler og simulerede synkroniseringssvar. Den aktive databases rettigheder, gendannelse fra produktionslager og fysisk installation på bestemte enheder er ikke afprøvet. Der er ikke kørt SQL mod en server.
- De oprindelige ZIP-filer med juleregressioner og rettelser samt den tidligere testrapport var utilgængelige. De 72 nye juleprøver kan derfor ikke sammenlignes én til én med de oprindelige tests. Se [testrapporten](TEST-REPORT-3.5.3.md).
