# Arbejde · Tid & Løn 3.5.7

Lokal version til gennemgang, bygget på den udgivne 3.5.6. Ingen nye personlige satser, ændringer af aftaler eller automatiske rettelser af gemte vagter.

## Hvad kan ændre et tal?

En beregnet løn kan ændre sig for registreringer, hvor de konkrete fejl nedenfor var udløst. Kontrollér især kombinerede minimumsregler, dagsbeløb med tidsgrænser, opdelte vagter og importerede planer med flere personer. Den valgte person eller vogn skal stemme med dine egne planer. Vurder også eventuelle nye kontrolpunkter. Appen foreslår fortsat ingen bestemt fordeling på en fridag uden aftalegrundlag.

## Rettelser efter gennemgangen

Numrene følger den private kontrolrapport. Eksemplerne er fiktive.

### Lagring, timer og offline

1. **Sletning.** En sletning må først vises i det aktive arbejdsrum, når lagringen er bekræftet. Ved lagerfejl kan du annullere uden at en senere gemning af en anden indstilling medfører den tidligere sletning. Det gælder også planer, ledige job, ruteskabeloner, listevalg og udbetalinger.
2. **Afbrudt gendannelse.** Appen kan frigive sin egen markering efter en mislykket gendannelse, selv når det gamle arbejdsdokument er ulæseligt. Beskadigede kontroldata kan arkiveres særskilt efter bekræftelse.
3. **Før-kopi.** En ulæselig kopi erstattes ikke. Før første ændring af et ældre dokument kræves en brugbar ekstra kopi, hvis den primære kopi er defekt.
4. **Ældre billeder.** Et oprindeligt lokalt dokument kan vise sine egne billeder før første gemning. Importerede id’er får ikke automatisk adgang til et ældre lokalt billedlager.
5. **Timer ved kontoskift.** Appen forsøger at gemme timeren før kontoskift. Ved lagerfejl blokeres almindeligt kontoskift. Ved tvunget skift knyttes den midlertidige timer til sit eget arbejdsrum i samme fane.
6. **Import.** De oprindelige validerede felter bevares uden automatisk tilføjelse af personregister eller teknisk fraværsreference.
7. **Offlinekopi.** Ved genåbning kan en manglende eller ufuldstændig cache hentes samlet igen. Indholdet kontrolleres mod den installerede version. En blandet pakke afvises.

### Løn, kontrol og historik

8. **Minimumsbetaling.** Et tilkald opfylder først sit eget minimum. Dagens samlede minimum supplerer derpå kun de manglende timer. Samme regler i forskellig rækkefølge giver samme løn.
9. **Dagsbeløb.** Ved valget Højeste sammenlignes alle berettigede dagsbeløb for samme job og kalenderdato, også ved delte vagter og tidsgrænser.
10. **Afrunding.** Delintervaller samles i øre gange minutter før afrunding. For 335 minutter à 160,14 kr. giver det 894,12 kr. uanset en placeret pause mellem intervallerne.
11. **Satsskift.** Appen kontrollerer den samlede overtidssats på begge sider af midnat og advarer, hvis den er lavere end timelønnen.
12. **Pause uden placering.** Skiftende tidsbestemte tillæg kan udløse en særskilt advarsel. Angiv tidspunkt for den ubetalte pause.
13. **Fridag over midnat.** Minutter, der allerede er sikkert klassificeret som søn- eller helligdag, er trukket ud af spørgsmålet om den uafklarede fordeling.
14. **Ældre fravær.** Arbejde og fravær på samme normale arbejdsdato kan findes uden en tidligere gemt teknisk reference. Begge registreringer bevares.
15. **Foreløbige beløb.** Uafklaret eller ugyldig manuel overtid markeres også ved afstemning, i lønskøn og i redigering. Et match i brutto er ikke i sig selv en godkendelse.
16. **Flere lønsedler.** Ved overlappende optjeningsperioder på samme job vises sedlerne enkeltvis med besked om manuel afstemning. Beløb og timer lægges ikke sammen i periodeoversigten.
17. **Simulator.** Tidligere arbejdsdage skal reelt tælle som normale dage i den valgte uge. En ATL-helligdag kan ikke optage en af pladserne. Et umuligt antal giver besked.
18. **Historik.** Nye kontrolhændelser fastholder deres oprindelige registreringstype. Ældre hændelser uden type ses fortsat i ufiltreret historik.

### Planer og registrering

19. **Personlige fridage.** Lønnen og Mine planer bruger samme person- og vognfilter ved importerede planer. Manuelle valg har fortsat forrang.
20. **Manglende arbejdsordning.** Formularen bruger jobbets gældende ordning, når en ældre plan ikke har sin egen.
21. **Flyttet plan.** Timeren kontrollerer job, dato og tilknytning, før den foreslår normale tider.
22. **Ugeskift.** Et lønskøn fra timeren afventer ved overlap med en vagt fra dagen før, også på en mandag.
23. **Kalender.** En løs registrering skjuler ikke længere andre planer uden sikker tilknytning.
24. **Delte vagter.** Formular, timer og prognose bruger et fælles grundlag ved flere planlagte vagter på samme dag.

Se [testresultater](TEST-REPORT-3.5.7.md), [lagring og gendannelse](MIGRATION-3.5.7.md), [lønregler](PAYROLL-RULES.md) og [begrænsninger](KNOWN-ISSUES.md).
