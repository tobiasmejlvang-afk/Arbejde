# Kontrolstatus, historik og gendannelse

Se også [versionsskift og lokale sikkerhedskopier i 3.5.7](MIGRATION-3.5.7.md). Den valgfri historiske registreringstype følger nye kontrolhændelser. Oprindelige hændelser uden type bevares.

## Hvor ligger data?

Kontrolcenter bruger en selvstændig journal i browserens lokale lager. Hvert arbejdsrum har sin egen nøgle. Appens almindelige dokument, billeder, timer, offlinekø og eksisterende synkroniseringsoplysninger har fortsat deres egne lagre. Demovisning bruger hukommelsen.

| Indhold | Nøgle |
|---|---|
| Vurderinger og hændelser i version 1 | `arbejde.review.v1:<arbejdsrummets nøgle>` |
| Kortvarig markør ved erstatning af data | `arbejde.review.replace.v1:<arbejdsrummets nøgle>` |
| Oprindelig kopi før første ændring af et ældre dokument | `<arbejdsrummets nøgle>.before-3.5.3` |

En almindelig kontrol uden statusændringer skriver intet. Åbne problemer udledes af beregningerne. Journalen indeholder først en hændelse ved en faktisk overgang, fx godkendelse eller udsættelse. Tidsstempler gemmes i UTC. Frister på en dato starter ved dansk midnat, også ved skift mellem sommer- og vintertid. Senere i dag betyder to timer frem, dog senest kl. 23.59.

Et stabilt review-ID følger problemets nøgle. Hver hændelse har eget ID, forgængere, arbejdsrumsgeneration, registrerings-ID, job-ID, dato, normaldato, problemkode, alvor, beregningsfingeraftryk, regelversion, status før og efter, tidspunkt, handling, forklaring og eventuel bemærkning og frist. Der kopieres ingen rå registrering, almindelig note, billede eller lønseddel til journalen. Filen kan alligevel afsløre datoer, ID'er og brugerens kontrolbemærkninger. Opbevar den privat.

## Sådan flyttes kontrolhistorik

1. Eksportér de almindelige arbejdsdata efter appens normale vejledning. Eksportér også kontrolhistorikken separat under **Eksportér kontrolhistorik**.
2. Brug samme arbejdsrum på den anden enhed. Lad almindelig synkronisering af arbejdsdata afslutte først. Forskellige konti kan ikke indlæse hinandens kontrolkopier.
3. Vælg **Indlæs kontrolhistorik**, vælg JSON-filen og bekræft fletningen. Kontrollér de genåbnede problemer. Ved manuelle ændringer på begge enheder kan den flettede kopi bagefter føres den anden vej.

En gammel arbejdsbackup uden kontrolmetadata kan stadig indlæses via almindelig import. Erstatning af arbejdsrummet genåbner tidligere vurderinger. En efterfølgende import af en ældre kontrolkopi bevarer historikken, men kan ikke genaktivere godkendelser fra før erstatningen. En almindelig synkronisering af samme kildedata bevarer vurderingerne.

Fletning af kontrolhistorik mellem enheder er manuel via fil. Der er ingen automatisk transport af journalen til Supabase. Der kræves ingen ny tabel, konto, servermigration eller produktionsændring. En ældre klient kan fortsat arbejde med sit normale dokument uden at overskrive journalen. En ældre klient kan ikke registrere en midlertidig ændring, der forsvinder igen, før Kontrolcenter ser den.

## Hvad sker der ved ændringer?

Før en handling genindlæses journalen, og appens aktuelle problemer genberegnes. Både problem, relevant grundlag og seneste kendte vurdering skal svare til den viste version. En samlet godkendelse gemmes i én skrivning. Hvis ét valgt problem er forældet, afvises hele handlingen.

En kritisk fejl kan markeres som set og forbliver aktiv. Kun en konkret advarsel med tilladelse fra kontrollen kan godkendes. En ændret beregning, udløbet udsættelse eller et genopstået problem åbnes igen. Et bortfaldet problem afsluttes automatisk. Ændringer af visningstekst påvirker ikke afgørelsen.

To enheder kan dele en fælles historik og derefter foretage forskellige vurderinger offline. Fletningen samler hændelser ud fra deres ID'er og forgængere. To uafhængige vurderinger af forskellige problemer bevares. Uforenelige vurderinger af samme problem genåbner kontrollen. Uret på enheden afgør ikke, hvem der har ret. Genindlæsning af samme fil opretter ingen nye hændelser.

En kopi kontrolleres for format, version, arbejdsrum, felttyper, datoer, unikke hændelser, gyldige forgængere, lovlige statusændringer og sammenhængende frister. Et ID med forskellige data i to kopier afvises. Validering beviser ikke, hvem der har oprettet en fil. Indlæs kun egne kopier. En beskadiget lokal journal eller en ukendt version giver utilgængelig kontrolstatus. De oprindelige data bevares.

## Afbrudt erstatning og samtidige faner

Hvis et arbejdsrum har en journal, sætter `prepareReplace()` en markør før kildeimport eller eksplicit erstatning efter en synkroniseringskonflikt. Ved afvist kildeændring kan kun den oprindelige instans annullere med `cancelReplace(token)`. Efter et gennemført skift afslutter `invalidate(reason, token)` tidligere vurderinger og fjerner markøren. Uden eksisterende journal kræves ingen midlertidig skrivning.

Hvis lageret er fuldt, eller browseren lukkes undervejs, blokerer markøren visning og brug af gamle godkendelser efter genstart. Frigør eventuelt lagerplads uden at slette appens data. Afslut derefter tidligere kontrolstatus. Gentaget afslutning af samme markør opretter ingen ekstra historik, selv hvis kun det sidste oprydningstrin fejlede.

Browserens lokale lager understøtter ingen fælles transaktion for de to dokumenter. Appen kontrollerer kildens og journalens version før skrivning og bekræfter den gemte værdi bagefter. Lagerhændelser mellem åbne faner fletter krydsende afgørelser. En lukket fane kan ikke levere en ubehandlet hændelse efter et nedbrud. Brug en separat kontrolkopi ved arbejde på flere enheder.

## Ældre dokumenter, ukendte felter og tilbagerulning

Appen åbner sit lager med `createDataStore(storage,key,{deferMigration:true})`. Indlæsning validerer kilden og bevarer de oprindelige rækker, også forskellen på manglende felt, tom streng, nul og falsk. Ingen skemamarkør, metode til overarbejde, fridagsmetode eller forbindelse til fravær udfyldes ved åbning. Et uændret dokument beholder også sin oprindelige formatering. Ved første faktiske gemning af en ændring i et ældre dokument gemmes og verificeres en før-kopi, hvis en sådan ikke allerede findes. Det oprindelige format bevares. Tidligere kald uden denne tilstand har fortsat den gamle migreringsadfærd.

Et ukendt felt på en eksisterende lokal registrering bevares som en uændret værdi knyttet til samme ID. Hvis formularen udelader feltet, føres den oprindelige værdi med ved gemning. Nye eller ændrede ukendte felter, prototypefelter og ikke-understøttede dokumenttyper afvises. Ugyldig lagret kilde forbliver tilgængelig som rå original. Streng ekstern backupvalidering og kontoens validering gælder stadig. Data med ukendte felter kan derfor kræve en kompatibel klient, før almindelig import, visse redigeringer eller synkronisering igen er mulig.

Den eksisterende synkronisering sammenligner fortsat den tidligere versions beregnede dokumentfingeraftryk. Selve overførslen bruger de validerede oprindelige felter. Ens data i to formater udløser ingen genudsendelse. En ændring, der ville nedgradere en nyere kopi, stoppes som konflikt. Tag først en kopi af begge versioner. Ved en formatkonflikt kan kun udgaven med det nyere format vælges.

Ved tilbagerulning gemmes begge backupfiler først. Gendan den tidligere appversion uden at rydde browserdata. Den ældre app anvender fortsat sit eget dokument og kender ikke journalen. Den kan selv gennemføre sin tidligere automatiske migrering af et ældre arbejdsdokument. Behold derfor før-kopien. Gendan kun arbejdsdata fra en kontrolleret kopi, hvis det er nødvendigt, da senere rettelser ellers kan gå tabt.

## Kontrol med fiktive data

`node --test --test-isolation=none review-store.test.js review-legacy.test.js data-store.test.js migration-sync.test.js cloud-sync.test.js`

Testene anvender hukommelseslagre og simulerede enheder. De omfatter blandt andet 5.000 problemer, dyb lighed af hele lønresultatet, oprindelige kildebytes, ukendte felter, ældre klienter, to faner, afbrudt erstatning, skrivefejl, frister og genstart. Der anvendes ingen produktionskonto eller produktionsdata.
