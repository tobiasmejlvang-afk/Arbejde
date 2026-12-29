# Lagring og versionsskift · 3.5.7

Versionen bruger fortsat arbejdsdokumentets skema 353. Læsning alene udløser ingen ny migrering af dokumentet. Ingen ændring af tabeller, adgangsregler, lønsatser eller kontooplysninger er nødvendig. Appens dokument, lokale kontroljournal, timer, billeder og synkroniseringsstatus har fortsat hver deres lagring.

## Før et versionsskift

1. Hent en sikkerhedskopi af arbejdsdata og en særskilt kontrolkopi fra Kontrolcenter. Gem dem privat. JSON-kopien indeholder billedhenvisninger. Billedfiler skal være bevaret på enheden eller synkroniseret.
2. Afslut eller gem kladder og timer. Kontrollér, at der ikke er en lagerfejl eller en synkroniseringskonflikt. Luk andre appvinduer.
3. Opdatér først efter udgivelse på den sædvanlige adresse. Vælg den tilbudte opdatering, når det passer. Undlad at rydde webstedsdata. En lokal testadresse har sit eget lager.
4. Kontrollér versionen i Quality Lab, nylige registreringer, historik og periodetal. En almindelig opdatering kræver ingen import.

## Lokale undtagelser

- En defekt før-kopi bevares. En alternativ kopi kan gemmes under arbejdsrummets nøgle med endelsen `.before-3.5.3.recovery`. Den kan hentes som **Ekstra før-kopi**. Hvis der ikke kan sikres en gyldig kopi, må den første ændring vente.
- Markeringen `.legacy-photos.untrusted` afgrænser adgang til ældre billed-id’er ved skift af dokument. Den sendes ikke med arbejdsdata.
- En afbrudt erstatning eller en beskadiget kontroljournal kan behandles under **Kontrolcenter**. Ved bekræftet reparation gemmes defekte rådata lokalt under den relevante nøgle med endelsen `.damaged.<token>`. Der skal være ledig plads til arkiveringen. Kontrollér vagterne igen efter reparation.
- Den oprindelige journalnøgle bruges fortsat. Nye hændelser har en valgfri historisk type. Manglende type på en ældre hændelse udfyldes aldrig ved gæt.

## Gendannelse og tilbagevenden

En import erstatter arbejdsdokumentet. Brug kun en kontrolleret sikkerhedskopi ved et faktisk gendannelsesbehov. Bevar nyere ændringer separat først. Indlæs en nødvendig kontrolkopi separat i samme arbejdsrum. Se [detaljer om kontrolhistorik](REVIEW-STORAGE.md).

Før en eventuel tilbagevenden til 3.5.6 skal du gemme begge kopier og afslutte timeren. Gendan den tidligere apppakke uden at rydde lageret. 3.5.6 har en streng validering af journalfelter og kan afvise en journal med nye typefelter. Behold den nye journal og åbn den igen med 3.5.7. Gendan aldrig hele arbejdsdokumentet blot for at komme tilbage til den tidligere programversion.
