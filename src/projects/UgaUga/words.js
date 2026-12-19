// UGA UGA – Begriffe nach Packs. Name/Tag haben (fast) nur eine Silbe, wie alle Texte der App.
// Begriffe dürfen lang sein – genau das macht das Erklären schwer. Keine doppelten Begriffe über Packs hinweg.

export const PACKS = [
    {
        id: 'haus', name: 'Haus', tag: 'HAUS', words: [
            'Kühlschrank', 'Zahnbürste', 'Staubsauger', 'Waschmaschine', 'Bügeleisen', 'Fernbedienung', 'Kopfkissen',
            'Wecker', 'Regenschirm', 'Schlüsselbund', 'Treppe', 'Badewanne', 'Spiegel', 'Fenster', 'Teppich', 'Toaster',
            'Mikrowelle', 'Steckdose', 'Glühbirne', 'Briefkasten', 'Türklingel', 'Sofa', 'Bücherregal', 'Kerze', 'Gießkanne',
            'Blumentopf', 'Wäscheklammer', 'Handtuch', 'Duschvorhang', 'Kleiderbügel', 'Schublade', 'Mülleimer', 'Besen',
            'Kaffeemaschine', 'Wasserkocher', 'Bratpfanne', 'Kochtopf', 'Schneebesen', 'Nudelholz', 'Dosenöffner',
            'Korkenzieher', 'Gefriertruhe', 'Heizung', 'Rauchmelder', 'Fußmatte', 'Garage', 'Dachboden', 'Keller',
            'Gartenzwerg', 'Rasenmäher', 'Hängematte', 'Gartenzaun', 'Hausschuhe', 'Bademantel', 'Schlafanzug',
            'Nachttisch', 'Stehlampe', 'Vorhang', 'Fernseher', 'Ladekabel', 'Kalender', 'Pflaster', 'Lagerfeuer',
            'Schaukelstuhl', 'Wäschekorb',
        ],
    },
    {
        id: 'tier', name: 'Tier', tag: 'TIER', words: [
            'Krokodil', 'Pinguin', 'Mammut', 'Elefant', 'Giraffe', 'Känguru', 'Schildkröte', 'Eichhörnchen', 'Igel',
            'Fledermaus', 'Qualle', 'Seestern', 'Delfin', 'Haifisch', 'Flamingo', 'Papagei', 'Pfau', 'Eule', 'Specht',
            'Storch', 'Marienkäfer', 'Schmetterling', 'Raupe', 'Biene', 'Ameise', 'Spinne', 'Schnecke', 'Regenwurm',
            'Frosch', 'Chamäleon', 'Nashorn', 'Nilpferd', 'Zebra', 'Gorilla', 'Faultier', 'Waschbär', 'Stinktier',
            'Dachs', 'Maulwurf', 'Hamster', 'Meerschweinchen', 'Wellensittich', 'Goldfisch', 'Esel', 'Ziege', 'Kamel',
            'Alpaka', 'Rentier', 'Eisbär', 'Walross', 'Robbe', 'Pelikan', 'Kolibri', 'Tintenfisch', 'Hummer',
            'Skorpion', 'Dinosaurier', 'Tiger', 'Löwe', 'Panda', 'Koala', 'Erdmännchen', 'Seepferdchen', 'Säbelzahntiger',
            'Wildschwein',
        ],
    },
    {
        id: 'pop', name: 'Pop & Film', tag: 'POP', words: [
            'Titanic', 'Harry Potter', 'Star Wars', 'Superheld', 'Zauberer', 'Vampir', 'Zombie', 'Roboter', 'Einhorn',
            'Drache', 'Pirat', 'Ritter', 'Prinzessin', 'Cowboy', 'Ninja', 'Detektiv', 'Geheimagent', 'Außerirdischer',
            'Zeitmaschine', 'Schatzkarte', 'Zauberstab', 'Popcorn', 'Kino', 'Oscar', 'Roter Teppich', 'Rockstar',
            'Gitarre', 'Schlagzeug', 'Mikrofon', 'Karaoke', 'Diskothek', 'Konzert', 'Festival', 'Influencer', 'Selfie',
            'Videospiel', 'Comic', 'Talkshow', 'Quizshow', 'Werbepause', 'Bösewicht', 'Stuntman', 'Schauspieler',
            'Regisseur', 'Filmkamera', 'Autogramm', 'Podcast', 'Hörbuch', 'Märchen', 'Dschungelcamp', 'Weihnachtsmann',
            'Osterhase', 'Frankenstein', 'Dracula', 'Sherlock Holmes', 'James Bond', 'Pippi Langstrumpf', 'Asterix',
            'Batman', 'Spider-Man', 'Rotkäppchen', 'Schneewittchen', 'Biene Maja', 'Weltraumschiff', 'Mumie',
        ],
    },
    {
        id: 'job', name: 'Job', tag: 'JOB', words: [
            'Feuerwehr', 'Polizei', 'Lehrer', 'Zahnarzt', 'Bäcker', 'Metzger', 'Friseur', 'Pilot', 'Astronaut', 'Kellner',
            'Gärtner', 'Bauernhof', 'Schornsteinfeger', 'Briefträger', 'Busfahrer', 'Taxi', 'Mechaniker', 'Elektriker',
            'Klempner', 'Tischler', 'Architekt', 'Programmierer', 'Journalist', 'Fotograf', 'Richter', 'Anwalt',
            'Bürgermeister', 'Hausmeister', 'Bibliothek', 'Tierarzt', 'Hebamme', 'Sanitäter', 'Bademeister',
            'Zauberkünstler', 'Clown', 'Dirigent', 'Ballett', 'Fußballtrainer', 'Schiedsrichter', 'Supermarktkasse',
            'Bankräuber', 'Spion', 'Kapitän', 'Matrose', 'Förster', 'Imker', 'Winzer', 'Bergsteiger', 'Taucher',
            'Kindergarten', 'Großraumbüro', 'Kaffeepause', 'Feierabend', 'Gehalt', 'Bewerbung', 'Praktikum',
            'Homeoffice', 'Videokonferenz', 'Drucker', 'Überstunden', 'Montagmorgen', 'Baustelle', 'Kran',
            'Krankenhaus', 'Visitenkarte',
        ],
    },
    {
        id: 'essen', name: 'Brot & Bier', tag: 'BROT', words: [
            'Brezel', 'Currywurst', 'Pommes', 'Döner', 'Pizza', 'Spaghetti', 'Lasagne', 'Schnitzel', 'Bratwurst',
            'Sauerkraut', 'Kartoffelsalat', 'Spiegelei', 'Pfannkuchen', 'Waffel', 'Croissant', 'Honig', 'Marmelade',
            'Müsli', 'Joghurt', 'Käsefondue', 'Raclette', 'Sushi', 'Hamburger', 'Hotdog', 'Zuckerwatte', 'Lebkuchen',
            'Glühwein', 'Apfelstrudel', 'Schwarzwälder Kirschtorte', 'Bienenstich', 'Gummibärchen', 'Lakritz',
            'Erdbeere', 'Banane', 'Ananas', 'Wassermelone', 'Zitrone', 'Knoblauch', 'Zwiebel', 'Gurke', 'Tomate',
            'Brokkoli', 'Spargel', 'Kürbis', 'Avocado', 'Champignon', 'Weißwurst', 'Leberkäse', 'Weißbier', 'Radler',
            'Sektflasche', 'Bierdeckel', 'Bierbauch', 'Espresso', 'Kakao', 'Limonade', 'Eiswürfel', 'Strohhalm',
            'Picknick', 'Frühstück', 'Buffet', 'Kochbuch', 'Grillwurst', 'Kartoffelpuffer', 'Schokolade',
        ],
    },
    {
        id: 'nacht', name: 'Nacht', tag: 'NACHT', adult: true, words: [
            'Kater', 'Filmriss', 'Afterparty', 'Türsteher', 'Barkeeper', 'Tequila', 'Wodka', 'Cocktail', 'Champagner',
            'Trinkspiel', 'Bierpong', 'Flaschendrehen', 'Wahrheit oder Pflicht', 'Knutschfleck', 'Zungenkuss',
            'Anmachspruch', 'Dating-App', 'Blind Date', 'One-Night-Stand', 'Walk of Shame', 'Seitensprung',
            'Liebesbrief', 'Eifersucht', 'Junggesellenabschied', 'Striptease', 'Strip-Poker', 'Dessous', 'Strumpfband',
            'Handschellen', 'Kondom', 'Kamasutra', 'Massageöl', 'Whirlpool', 'Wasserbett', 'Nacktbaden', 'FKK-Strand',
            'Schlafzimmerblick', 'Bettgeflüster', 'Pole Dance', 'Rotlichtviertel', 'Lippenstift', 'Sixpack',
            'Tanzfläche', 'Nachtbus', 'Sperrstunde', 'Polonaise', 'Lapdance', 'Erotikroman', 'Rosenblätter',
            'Discokugel', 'Schnapsidee', 'Absacker', 'Konfetti', 'Nebelmaschine', 'Promille', 'Pyjamaparty',
            'Liebesnest', 'Hotelzimmer', 'Tattoo', 'Piercing', 'Katerfrühstück',
        ],
    },
]

export const PACK_IDS = PACKS.map((p) => p.id)
