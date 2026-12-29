# Kontrolcenter · 3.5.7

Historikfilteret bruger typen på tidspunktet for vurderingen. Hændelser fra en ældre udgave uden gemt type vises under **Historik** uden typefilter. Ved en nattevagt over søndag viser en uafklaret fridag kun de minutter, som stadig skal vurderes. Tidsafhængige tillæg kan udløse et spørgsmål om placeringen af en ubetalt pause.

## Sådan bruger du det

På **Overblik** tæller overskriften vagter. Linjen under tæller de enkelte advarsler og kritiske fejl. En vagt kan have flere problemer. Tryk på overskriften eller pilen for at åbne datoerne. Vælg en række for at gå direkte til netop dét problem. Brug **Åbn kontrolcenter** for at se hele listen. Kontrolcenter findes også via Arbejdstid, Løn og Mere.

- **Vis beregning** viser arbejdsdato, berørte minutter, satsfordeling og lønmotorens forklaring. Mangler en sats, er beløbet ufuldstændigt. Ved en manuel afvigelse kan du også se motorens automatiske sammenligning.
- **Ret** åbner den relevante vagt eller aftale. Kontrollér fremhævet felt, før- og efterbeløb og perioder. Vælg **Gem**, når du er sikker. **Annuller** kasserer kladden. En satsændring på jobbet kan påvirke andre vagter. Kontrollér dens startdato og godkend eventuel tilbagevirkende kraft særskilt.
- **Godkend** viser nøjagtigt den afvigelse, der kvitteres for. Bemærkning er valgfri. Bekræft vurderingen. En foreløbig fordeling er stadig foreløbig. Flere godkendelser kan vælges via skyderikonet og **Vælg til godkendelse**. Kun afkrydsede afvigelser medtages. Et nødvendigt manglende valg skal rettes først. En kritisk fejl kan markeres **Set** og forbliver aktiv.
- **Gennemgå senere** giver seks muligheder. Vælg senere i dag, i morgen, tre eller syv dage, næste lønperiode eller en dato. Fristen er i dansk tid. Åbn dem før fristen via skyderikonet og **Udskudte**. Når der kun er udskudte kontroller, har Overblik en neutral genvej.
- **Genåbn** en udskudt kontrol, eller vælg **Godkendte → Fortryd godkendelse**. Fanen indeholder også de enkelte godkendelser på delvist gennemgåede vagter. Under **Historik** ser du hændelser med tidspunkt, arbejdsdato, årsag og tidligere og ny status.
- Åbn **Filtre og handlinger** for samlet status, frister og **Kør ny kontrol**. Søg på dato, tekst, vogn eller tur. Filtrér på startdato, ISO-uge med ugeår, måned, år, lønperiode, job, type, problem, alvor og status. Lønperioden er den periode, der indeholder den valgte dato for det enkelte job. Vælg nyeste, ældste eller mest alvorlige først. Tryk på den aktive fane for at nulstille udvalget.

I statusbjælken har fejl forrang. En vagt med tre kritiske fejl tæller som én i det røde felt. Udskudte og delvist godkendte vagter bliver først en del af det grønne antal, når alle udeståender er væk og mindst én gyldig godkendelse er tilbage. Vagter uden problemer tælles for sig i filtermenuen. En utilgængelig kontrol er ingen godkendelse.

Automatisering styres fortsat under Lønassistent. Ved automatisk kontrol ses også eksempler i lønperioden. Ved **Spørg mig** vises antal. Hvis alle åbne afvigelser er sat til manuel kontrol, viser Overblik en neutral adgang. Kritiske fejl vises altid. Den samlede kontrol medtager alle job. Ingen kontroltilstand må redigere en vagt eller en sats.

## Hvor kommer advarslerne fra?

Formular, dagstimer og planimport gemmer kun faktisk arbejde gennem den sædvanlige gemmehandling. En kørende timer eller en planlagt tur er ikke en lønregistrering. Ved visning beregner appen alle vagter i deres uge- og jobkontekst, før den filtrerer. Lønperiodens udpluk bruger fortsat jobRows og de eksisterende perioderegler. payAlerts anvender det aktuelle kontrolresultat for periodens vagter. Lønkontrol til lønsedler og Lønassistentens øvrige forslag er bevaret.

calculateAll, effectiveJob og betalingsberegningen leverer løn, normale dage, satser og de konkrete beslutninger bag advarslerne. Oplysninger til kontrollen knyttes til beregningsrækker i hukommelsen. De bliver aldrig felter i en gemt vagt. review-issues.js angiver årsag og handling uden at søge i advarselstekster. review-view.js grupperer og filtrerer. review-editor.js sammenligner formularens startværdier med kladden og beregner konsekvensen via samme motor. review-store.js håndterer journal og frister. review-ui.js forbinder disse med appens dialoger, navigation og timer.

| Problemkode | Hvad skal vurderes? |
| --- | --- |
| MISSING_NORMAL_SCHEDULE | Manglende aftalte tider eller uvalgt grundlag, når beregningen kræver det. Faktisk start med dagsnorm kræver ingen faste tider. |
| REST_DAY_RATE_UNDEFINED | Aftalen for en ugentlig fridag er uafklaret. Jobbets review, first3 og tier2 ændres aldrig af en enkelt vagt. |
| OVERTIME_ALLOCATION_UNCONFIRMED | Fordeling af de viste ekstra minutter. De indgår allerede i beregningen og skal ikke lægges til igen. |
| MANUAL_OVERTIME_DIFFERENCE | Gyldigt manuelt valg afviger fra automatikken. Ved uafklaret fridag er et gyldigt valg, også nul, en afklaring. |
| INVALID_MANUAL_OVERTIME | En værdi uden for de gyldige hele minutter kræver rettelse. |
| MISSING_WAGE_RATE, LOW_TOTAL_RATE | Nødvendig sats mangler, eller en samlet sats skal sammenholdes med grundlønnen. |
| UNKNOWN_BREAK_TIME, UNKNOWN_MIDNIGHT_BREAK, CLOCK_CHANGE | En pauses placering eller et urskift kan have betydning. |
| TIMEMAP_NET_DIFFERS, LEGACY_ABSENCE_CONFLICT | Kontrollér importeret nettotid eller historisk fravær. |
| MANUAL_HOLIDAY_RATE, HOLIDAY_WORK_CONFLICT | Afstem søn- eller helligdagsbetaling og arbejde på en arbejdsfri dag. |
| PARTIAL_PIECE_RATE, SH_ALREADY_INCLUDED | Undersøg delvis dækning af tømninger eller en ekstra SH-procent ved samlet frivalg. |

En historisk post uden felter beholder den oprindelige beregningsvej. En post med tomme tidsfelter kan have en anden beregningsvej. Begge kan åbnes uden at formularens standarder bliver gemt. Datoen i kortet er startdatoen. Den normale arbejdsdato bruges fortsat til den ugentlige tælling. I historikken bruges normaldatoen, når den findes.

## Data og opdatering

Se [separat kontroljournal, backup, konflikter og tilbageførsel](REVIEW-STORAGE.md). Ingen ny overenskomstfortolkning, ny database eller servermigration. Opdateringsbeskeden må først bruges, når timer og kladder er afsluttet og andre vinduer lukket. Undlad at rydde webstedsdata. Udgaven er til gennemgang på en separat branch.

Se også [testene](TEST-REPORT-3.5.7.md) og [kendte begrænsninger](KNOWN-ISSUES.md).
