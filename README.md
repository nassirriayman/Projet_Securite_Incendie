# Projet Sécurité Incendie — outil d’aide au contrôle

Site d’aide à l’analyse réglementaire de la sécurité incendie, réalisé en alternance chez Qualiconsult.
Il couvre deux familles de bâtiments :

- **Habitation** : arrêté du 31 janvier 1986 modifié (classement en familles, douze modules) ;
- **ERP** (établissements recevant du public) : règlement du 25 juin 1980 modifié — classement (GN, PE 2) et dispositions constructives du 1ᵉʳ groupe, articles **CO 1 à CO 25**.

Site en ligne : <https://nassirriayman.github.io/Projet_Securite_Incendie/>

## Ce que fait l’outil

1. On répond à des questions sur le bâtiment. Seules les questions utiles s’affichent, selon les réponses précédentes.
2. Chaque réponse donne un résultat d’une ligne, avec l’article : **conforme**, **non conforme** ou **information**.
3. Les réponses déjà données sont reprises d’une partie à l’autre (hauteur, catégorie, mode de distribution, stabilité au feu…), pour ne jamais poser deux fois la même question.
4. La **vue d’ensemble** dessine **le bâtiment du dossier** (plain-pied, étages, sous-sols, ailes, bâtiments séparés). Chaque partie du règlement y est colorée selon son état, et un clic affiche son détail. Rien n’est inventé : ce qui n’est pas renseigné reste en pointillés. Elle indique aussi la prochaine étape.
5. L’écran **Non-conformités et suivi** permet de noter le responsable, l’échéance et l’observation de chaque écart, d’ajouter des réserves et de tenir le journal des interventions. Le suivi ne change jamais un verdict.
6. La **recherche** (Ctrl + K) mène à un article ou à une question.
7. La partie **Rapport** rassemble l’identification du projet, le classement, l’avancement et toutes les non-conformités. Elle s’imprime en A4 ou s’enregistre en PDF.
8. Tout est **enregistré automatiquement dans le navigateur**. Rien n’est envoyé sur Internet : il n’y a ni serveur ni base de données. Les boutons **Exporter / Importer** permettent de sauvegarder une analyse dans un fichier `.json` et de la rouvrir sur un autre poste.

## Organisation du code (dossier `src`)

| Fichier | Rôle |
|---|---|
| `main.tsx` | Point d’entrée : affiche l’application dans la page. |
| `App.tsx` | Page d’accueil, choix Habitation / ERP, et toute la partie Habitation. |
| `regulations.ts` | Règles de la partie Habitation (questions et résultats de chaque module). |
| `ErpModule.tsx` | « Chef d’orchestre » de l’ERP : menu latéral, avancement, partage des réponses entre parties, export / import. |
| `ErpWorkspace.tsx` | 01 · Classement : type, effectif et catégorie (seuils du PE 2). |
| `ErpTypeForm.tsx` | Questions et calcul de l’effectif propres à chaque type (J à Y). Utilisé pour un ERP seul et pour chaque exploitation d’un groupement. |
| `ErpGroupement.tsx` | Plusieurs exploitations dans un même bâtiment (GN 2). |
| `ErpConstruction.tsx` | 02 · Desserte et façades (CO 1 à CO 5). |
| `ErpIsolement.tsx` | 03 · Isolement par rapport aux tiers (CO 6 à CO 10). |
| `ErpStructure.tsx` | 04 · Résistance au feu des structures (CO 11 à CO 14). |
| `ErpCouverture.tsx` | 05 · Couvertures (CO 16 à CO 18). |
| `ErpFacade.tsx` | 06 · Façades (CO 19 à CO 22). |
| `ErpDistribution.tsx` | 07 · Distribution intérieure (CO 23 à CO 25). |
| `ErpDashboard.tsx` | Vue d’ensemble : schéma du bâtiment, avancement, panneau de détail, prochaine étape. |
| `buildingModel.ts` | Modèle du bâtiment : fiche de configuration + réponses → ce que l’on peut dessiner, ce qui manque, ce qui se contredit. |
| `BuildingView.tsx` | Moteur de dessin SVG : construit la coupe à partir du modèle (niveaux, sous-sols, ailes, bâtiments, tiers). |
| `BuildingConfigForm.tsx` | Fiche « Configuration du bâtiment ». |
| `ErpSuivi.tsx` | Non-conformités, actions correctives, réserves et journal. |
| `ErpSearch.tsx` | Recherche rapide. |
| `ErpReport.tsx` | Rapport imprimable. |
| `ui.tsx` | Briques visuelles communes : icônes, badges de statut, fenêtres. |
| `coQuestions.tsx` | **Moteur commun** des questionnaires : types de questions (oui/non, nombre, choix), résultats, synthèse, bilan pour le rapport. |
| `ErpErrorBoundary.tsx` | Écran de secours si une analyse enregistrée est abîmée. |
| `persist.ts` | Enregistrement automatique dans le navigateur, export et import des analyses. |
| `style.css` | Apparence de tout le site (ordinateur, tablette, téléphone, impression). |
| `report-habitation.css` | Apparence du rapport Habitation imprimé. |

### Ajouter un nouvel article ERP

Chaque partie suit le même modèle :

1. créer un fichier `ErpXxx.tsx` ;
2. pour chaque article, écrire ses questions avec le moteur `createBuilder` (`yesno`, `number`, `choice`), en donnant à chaque question l’article et la règle à vérifier ;
3. pour une conclusion affichée en texte (dispense, incohérence…), l’ajouter aux `notes` de `useReport` : sinon elle n’apparaît pas au rapport ;
4. dans `ErpModule.tsx`, ajouter le nom de la partie au type `ErpView`, une ligne dans la liste `GROUPS` et le bloc qui l’affiche.

Les numéros, l’affichage, le comptage des non-conformités, l’avancement, l’enregistrement et le rapport fonctionnent alors tout seuls.

## Le schéma du bâtiment

- Les formes viennent de la fiche « Configuration du bâtiment » et des réponses. Une donnée absente vaut `null` et s’affiche « à préciser ».
- Les couleurs viennent uniquement des résultats du questionnaire. Le schéma ne crée aucun verdict et ne remplace pas un plan.
- La fiche ne modifie aucune réponse. Si elle contredit le questionnaire, l’écran le signale.

## Règles de design

- **Rouge** : uniquement une non-conformité (et le logo). **Vert** : conforme. **Ambre** : à vérifier. **Bleu** : actions et réponses choisies.
- Un statut est toujours écrit avec une icône et un mot, jamais avec la couleur seule.
- Les couleurs sont définies une seule fois, en haut de `style.css`.

## Mise en ligne

Le code est stocké sur GitHub. À chaque envoi (`push`) sur la branche `main`, le robot **GitHub Actions** (fichier `.github/workflows/pages.yml`) :

1. installe les outils ;
2. vérifie le code (TypeScript) et fabrique le site (`npm run build`) ;
3. le publie sur **GitHub Pages**, environ une minute plus tard.

Si la vérification échoue, le site n’est pas mis à jour : l’ancienne version reste en ligne.

## Travailler sur son ordinateur

```bash
npm install      # une seule fois
npm run dev      # site de travail sur http://localhost:5173
npm run build    # vérification + fabrication du site final
```

Outils : **React** (le site est construit en briques réutilisables), **TypeScript** (JavaScript vérifié avant la mise en ligne), **Vite** (assemble les fichiers en un site léger).

## Limites

L’outil est une aide au raisonnement du contrôleur. Il ne remplace pas la lecture des textes officiels ni l’avis motivé du contrôleur technique. Les interprétations encore à valider avec le tuteur sont signalées dans les parties concernées.
