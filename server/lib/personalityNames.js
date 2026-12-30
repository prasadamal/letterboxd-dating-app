// The words of the film personality: names, emoji, taglines and colours. Which one someone gets is decided in
// filmPersonality.js. Rules for adding one:
//  - It has to be true for everyone who gets it: say what the films say, nothing about the person's life.
//  - Kind, never at anyone's expense. A real person (a director, a star) is praised or left out.
//  - Emoji every phone the app supports can draw (Android 7: Emoji 4 or older; 🦸 is older than this rule), and a name that fits two lines.

export const ARCHETYPES = {
  fresh: { name: 'Fresh Reel', emoji: '🎞️', tagline: 'Swipe a few more films to reveal your film personality.', colors: ['#3A3A48', '#6E6E86'] },

  // Genres
  romantic: { name: 'Hopeless Romantic', emoji: '💘', tagline: 'Here for the yearning, the rain and the airport sprint.', colors: ['#FF4F9A', '#FF9A6B'], trait: 'Romance at heart 💘' },
  thrill: { name: 'Midnight Thrill-Seeker', emoji: '🔪', tagline: 'Twists, tension and a body count. Lights off, obviously.', colors: ['#1F2A44', '#E63946'], trait: 'Thriller fan 🔪' },
  crime: { name: 'Underworld Insider', emoji: '🕶️', tagline: 'Gangsters, heists and one last job. You always root for the wrong side.', colors: ['#1B1B1E', '#8D0801'], trait: 'Crime buff 🕶️' },
  horror: { name: 'Fright Night Regular', emoji: '👻', tagline: 'If nobody screamed, was it even a movie night?', colors: ['#2A0A0A', '#C1121F'], trait: 'Horror fan 👻' },
  scifi: { name: 'Sci-Fi Dreamer', emoji: '🚀', tagline: 'Space, time and other worlds. Reality is overrated.', colors: ['#0F2A4A', '#4BE1FF'], trait: 'Sci-fi head 🚀' },
  fantasy: { name: 'Keeper of the Map', emoji: '🐉', tagline: 'Dragons, prophecies, a map on page one. You’re packed already.', colors: ['#1B4332', '#D4A373'], trait: 'Fantasy fan 🐉' },
  animation: { name: 'Animation Devotee', emoji: '✨', tagline: 'Hand-drawn or pixel-perfect, animation is cinema.', colors: ['#06D6A0', '#B8F03A'], trait: 'Animation lover ✨' },
  anime: { name: 'Anime Soul', emoji: '🌸', tagline: 'One sky, one train, one meal drawn that beautifully, and you’re gone.', colors: ['#FF8FAB', '#5E60CE'], trait: 'Anime fan 🌸' },
  feelgood: { name: 'Feel-Good Fanatic', emoji: '🌈', tagline: 'Comfort films, happy endings and songs you hum for days.', colors: ['#FFB627', '#FF6B3D'], trait: 'Comfort watcher 🌈' },
  musical: { name: 'Front-Row Singalong', emoji: '🎶', tagline: 'Of course they burst into song. How else would you say it?', colors: ['#B5179E', '#FFD166'], trait: 'Musical fan 🎶' },
  action: { name: 'Blockbuster Believer', emoji: '💥', tagline: 'Big screen, big sound, bigger popcorn.', colors: ['#FF5A1F', '#7B2CBF'], trait: 'Action fan 💥' },
  war: { name: 'Frontline Historian', emoji: '🎖️', tagline: 'You come for the history and stay for the people caught in it.', colors: ['#3A4A2A', '#A68A64'], trait: 'War films 🎖️' },
  western: { name: 'High Noon Regular', emoji: '🤠', tagline: 'Two people, one dusty street and a very long stare.', colors: ['#7F4F24', '#E76F51'], trait: 'Western fan 🤠' },
  drama: { name: 'Drama Devotee', emoji: '🎭', tagline: 'Big feelings, bigger performances. Tissues within reach.', colors: ['#2B2D7C', '#8F6BFF'], trait: 'Drama lover 🎭' },
  docs: { name: 'Truth Seeker', emoji: '🎥', tagline: 'Real stories hit harder than anything a writers’ room could invent.', colors: ['#3D405B', '#81B29A'], trait: 'Doc nerd 🎥' },

  // Kinds of film that aren't a genre
  hero: { name: 'Superhero Purist', emoji: '⚡', tagline: 'Every universe, every cape. You stay for the scene after the credits.', colors: ['#D00000', '#1D3557'], trait: 'Superhero fan ⚡' },
  mass: { name: 'Front-Row Whistler', emoji: '🥁', tagline: 'Slow-motion entries, punch lines, confetti. The louder the hall, the better.', colors: ['#E85D04', '#9D0208'], trait: 'Mass film fan 🥁' },
  slowburn: { name: 'Slow Burner', emoji: '🕯️', tagline: 'Long looks, quiet rooms and endings that follow you home.', colors: ['#22223B', '#C9ADA7'], trait: 'Slow-burn fan 🕯️' },
  epic: { name: 'Three-Hour Club', emoji: '⏳', tagline: 'Under two hours is a trailer. You came to stay.', colors: ['#5F0F40', '#FB8B24'], trait: 'Loves them long ⏳' },
  debate: { name: 'Debate Starter', emoji: '🗯️', tagline: 'Half the room walked out. You’d like to explain why they’re wrong.', colors: ['#9B2226', '#EE9B00'], trait: 'Picks a side 🗯️' },
  canon: { name: 'Canon Keeper', emoji: '🏛️', tagline: 'The classics are classics for a reason, and you did the homework.', colors: ['#7F4F24', '#E9C46A'], trait: 'Classic soul 🏛️' },
  gems: { name: 'Hidden Gem Hunter', emoji: '💎', tagline: 'You were into it before it was cool. Probably still are.', colors: ['#3A0CA3', '#4CC9F0'], trait: 'Niche taste 💎' },

  // Eras
  golden: { name: 'Golden Age Dreamer', emoji: '🎩', tagline: 'Black-and-white, sharp suits, sharper lines. They had faces then.', colors: ['#2B2D42', '#CDB380'], trait: 'Golden age fan 🎩' },
  eighties: { name: '80s Rewinder', emoji: '📼', tagline: 'Synths, big hair and practical effects. Be kind, rewind.', colors: ['#7209B7', '#F72585'], trait: '80s soul 📼' },
  nineties: { name: '90s Kid at Heart', emoji: '💿', tagline: 'The best decade for films, and you’ll take questions.', colors: ['#118AB2', '#EF476F'], trait: '90s soul 💿' },
  noughties: { name: '2000s Throwback', emoji: '📀', tagline: 'You know these DVD menus by heart.', colors: ['#3A86FF', '#8338EC'], trait: '2000s soul 📀' },
  fresh20s: { name: 'Opening Weekender', emoji: '🎫', tagline: 'New release? You already have the ticket.', colors: ['#00B4D8', '#90E0EF'], trait: 'Loves new films 🎫' },

  // One cinema, one part of the world, or all of it
  language: { name: 'Cinema Loyalist', emoji: '🎟️', tagline: 'You know one cinema inside out, its stars, its classics and its new releases.', colors: ['#FF8A3D', '#B5179E'] },
  scene: { name: 'Scene Expert', emoji: '🎯', tagline: 'One cinema, one kind of film, and nobody knows it better.', colors: ['#006D77', '#E29578'] },
  region: { name: 'Region Explorer', emoji: '🌐', tagline: 'Many languages, one corner of the world, and you know your way around.', colors: ['#0077B6', '#F4A261'] },
  world: { name: 'World Cinema Nomad', emoji: '🌏', tagline: 'Subtitles are a feature, not a bug.', colors: ['#0B6E4F', '#3DB2FF'], trait: 'Subtitles on 🌏' },

  // One franchise, director or star
  family: { name: 'Franchise Faithful', emoji: '🦸', tagline: 'One universe, every chapter, opening weekend.', colors: ['#C1121F', '#1D3557'] },
  director: { name: 'Auteur Devotee', emoji: '🎬', tagline: 'You follow a director, not a genre.', colors: ['#14213D', '#FCA311'] },
  star: { name: 'Star Follower', emoji: '⭐', tagline: 'If they’re in it, you’re watching it. First day, first show.', colors: ['#F72585', '#FFB627'] },

  // Two genres at once. `pair` is the two signals it stands for.
  dangerousRomantic: { pair: ['romantic', 'thrill'], name: 'Dangerous Romantic', emoji: '🌹', tagline: 'You want the kiss and the plot twist, ideally in the same scene.', colors: ['#6A040F', '#FF4F9A'] },
  gothicRomantic: { pair: ['romantic', 'horror'], name: 'Gothic Romantic', emoji: '🥀', tagline: 'Till death do us part, and then a bit longer.', colors: ['#240046', '#C9184A'] },
  starCrossed: { pair: ['romantic', 'scifi'], name: 'Star-Crossed Dreamer', emoji: '🌌', tagline: 'Love across time and space. A few light years never stopped anyone.', colors: ['#10002B', '#FF70A6'] },
  storybook: { pair: ['romantic', 'fantasy'], name: 'Storybook Heart', emoji: '🏰', tagline: 'Once upon a time still works on you every time.', colors: ['#7B2CBF', '#FFAFCC'] },
  loverFighter: { pair: ['romantic', 'action'], name: 'Lover and Fighter', emoji: '💞', tagline: 'Save the world, get the girl or the guy, be home by the credits.', colors: ['#D00000', '#FF8FA3'] },
  romcom: { pair: ['romantic', 'feelgood'], name: 'Rom-Com Regular', emoji: '🥂', tagline: 'They’ll end up together. You know it, they don’t. Perfect.', colors: ['#FF5D8F', '#FFC15E'] },
  heartbroken: { pair: ['romantic', 'drama'], name: 'Beautifully Heartbroken', emoji: '💔', tagline: 'If it doesn’t hurt a little, was it really a love story?', colors: ['#3C096C', '#E0AAFF'] },
  drawnHearts: { pair: ['romantic', 'animation'], name: 'Drawn to Love', emoji: '💗', tagline: 'Soft hearts, painted skies. You feel things in full colour.', colors: ['#FF99C8', '#A9DEF9'] },
  lightsOff: { pair: ['thrill', 'horror'], name: 'Lights-Off Specialist', emoji: '🔦', tagline: 'You check behind the door in the film and in the hallway.', colors: ['#0B090A', '#BA181B'] },
  mindBender: { pair: ['thrill', 'scifi'], name: 'Mind-Bender', emoji: '🌀', tagline: 'You live for the twist that makes you watch it all again.', colors: ['#03045E', '#7B2CBF'] },
  adrenaline: { pair: ['thrill', 'action'], name: 'Adrenaline Chaser', emoji: '🏎️', tagline: 'Edge of the seat is the only seat.', colors: ['#212529', '#FF5400'] },
  partnerInCrime: { pair: ['thrill', 'feelgood'], name: 'Partner in Crime', emoji: '🃏', tagline: 'Half of you wants a suspect, the other half wants a laugh.', colors: ['#2D6A4F', '#FFB703'] },
  greyArea: { pair: ['thrill', 'drama'], name: 'Moral Grey Area', emoji: '🌗', tagline: 'Good people, bad choices, no easy endings. Just how you like it.', colors: ['#343A40', '#ADB5BD'] },
  screamLaugh: { pair: ['horror', 'feelgood'], name: 'Scream and Giggle', emoji: '🎃', tagline: 'You laugh at the scary bits and check the locks later.', colors: ['#3D0066', '#FF7900'] },
  finalFrontier: { pair: ['horror', 'scifi'], name: 'Something in the Vents', emoji: '👽', tagline: 'In space no one can hear you scream. You try anyway.', colors: ['#081C15', '#70E000'] },
  lastStanding: { pair: ['horror', 'action'], name: 'Last One Standing', emoji: '🏹', tagline: 'You’ve had a plan for the zombies for years.', colors: ['#370617', '#F48C06'] },
  quietDread: { pair: ['horror', 'drama'], name: 'Haunted Heart', emoji: '🌘', tagline: 'The ghost is never just a ghost, and you know it.', colors: ['#1A1423', '#B75D69'] },
  worldSaver: { pair: ['scifi', 'action'], name: 'World Saver', emoji: '🌠', tagline: 'The planet has two hours left. That’s plenty.', colors: ['#023E8A', '#FF6D00'] },
  existential: { pair: ['scifi', 'drama'], name: 'Existential Astronaut', emoji: '🌑', tagline: 'You came for the spaceship and stayed for the meaning of life.', colors: ['#0D1B2A', '#778DA9'] },
  cartographer: { pair: ['scifi', 'animation'], name: 'Dream Cartographer', emoji: '🗺️', tagline: 'If someone can imagine it, you want to go there.', colors: ['#4361EE', '#80FFDB'] },
  popcornHost: { pair: ['action', 'feelgood'], name: 'Popcorn Party Host', emoji: '🍿', tagline: 'Explosions, jokes, everyone on the sofa. That’s the plan.', colors: ['#FB5607', '#FFBE0B'] },
  epicHeart: { pair: ['action', 'drama'], name: 'Epic Heart', emoji: '⚔️', tagline: 'The fight only counts if you care who wins.', colors: ['#5F0F40', '#E36414'] },
  cartoonHero: { pair: ['action', 'animation'], name: 'Hero in Training', emoji: '🥋', tagline: 'Every great hero was drawn first.', colors: ['#F94144', '#43AA8B'] },
  laughCry: { pair: ['feelgood', 'drama'], name: 'Laugh-Cry Expert', emoji: '🎈', tagline: 'You want to cry, but make it funny.', colors: ['#4D908E', '#F9C74F'] },
  saturdayMorning: { pair: ['feelgood', 'animation'], name: 'Saturday Morning Soul', emoji: '🥞', tagline: 'Pyjamas, breakfast, something that makes everyone smile.', colors: ['#FFCA3A', '#8AC926'] },
  criesAtCartoons: { pair: ['animation', 'drama'], name: 'Cries at Cartoons', emoji: '💧', tagline: 'You know exactly which first ten minutes we mean.', colors: ['#277DA1', '#BDE0FE'] },

  // Nothing stands out: a name for how someone watches instead of what. These are always true.
  optimist: { name: 'Popcorn Optimist', emoji: '😍', tagline: 'You sit down hoping to love it, and you nearly always do.', colors: ['#FF9E00', '#FF4D6D'] },
  tough: { name: 'Toughest Seat in the House', emoji: '🔍', tagline: 'Films have to earn it with you. When you love one, it’s worth watching.', colors: ['#212F45', '#4D194D'] },
  festival: { name: 'Festival Pass Holder', emoji: '🎪', tagline: 'Five countries before lunch, and room for one more after.', colors: ['#2EC4B6', '#FF9F1C'] },
  timeTraveller: { name: 'Time Traveller', emoji: '🕰️', tagline: 'Fifty years of films, and you’re at home in all of them.', colors: ['#386641', '#F2E8CF'] },
  crowd: { name: 'Voice of the Crowd', emoji: '🙌', tagline: 'You love what the whole row loves, and you clap at the end.', colors: ['#F15BB5', '#FEE440'] },
  seenAll: { name: 'Seen It Already', emoji: '👀', tagline: 'Whatever we put on, you’ve been there. We’re trying to keep up.', colors: ['#540B0E', '#E09F3E'] },
  freshEyes: { name: 'Fresh Eyes', emoji: '🌱', tagline: 'So many great films still ahead of you. We’re a bit jealous.', colors: ['#2D6A4F', '#B7E4C7'] },
  strict: { name: 'Strict but Fair', emoji: '⚖️', tagline: 'Half yes, half no, and a good reason for each.', colors: ['#33415C', '#979DAC'] },
  eclectic: { name: 'Genre Hopper', emoji: '🎲', tagline: 'Horror on Monday, rom-com on Tuesday. No notes.', colors: ['#8F6BFF', '#FF4F9A'] }
}

/** The pair of two genre signals, whichever comes first, or null when it has no name of its own. */
const PAIRS = new Map(Object.entries(ARCHETYPES).flatMap(([key, a]) => (a.pair ? [[[...a.pair].sort().join('+'), key]] : [])))
export const pairOf = (one, other) => PAIRS.get([one, other].sort().join('+')) || null

// What people call a director, where the last word of the name isn't it: family names that come first (Bong,
// Park, Wong), names shared by two directors (the Andersons), and the names fans use (Mani Ratnam, Lokesh, GVM).
const DIRECTOR_CALLED = {
  'Bong Joon-ho': 'Bong Joon-ho',
  'Park Chan-wook': 'Park Chan-wook',
  'Lee Chang-dong': 'Lee Chang-dong',
  'Kim Jee-woon': 'Kim Jee-woon',
  'Wong Kar-wai': 'Wong Kar-wai',
  'Zhang Yimou': 'Zhang Yimou',
  'Chen Kaige': 'Chen Kaige',
  'Ang Lee': 'Ang Lee',
  'Spike Lee': 'Spike Lee',
  'Edward Yang': 'Edward Yang',
  'Hou Hsiao-hsien': 'Hou Hsiao-hsien',
  'Tsai Ming-liang': 'Tsai Ming-liang',
  'Apichatpong Weerasethakul': 'Apichatpong',
  'Wes Anderson': 'Wes Anderson',
  'Paul Thomas Anderson': 'Paul Thomas Anderson',
  'Ridley Scott': 'Ridley Scott',
  'Tony Scott': 'Tony Scott',
  'Peter Jackson': 'Peter Jackson',
  'James Cameron': 'James Cameron',
  'Brad Bird': 'Brad Bird',
  'Pete Docter': 'Pete Docter',
  'Jordan Peele': 'Jordan Peele',
  'Ari Aster': 'Ari Aster',
  'Joel & Ethan Coen': 'Coen Brothers',
  'Coen brothers': 'Coen Brothers',
  'Anthony & Joe Russo': 'Russo Brothers',
  'Mani Ratnam': 'Mani Ratnam',
  'Satyajit Ray': 'Satyajit Ray',
  'Karan Johar': 'Karan Johar',
  'Yash Chopra': 'Yash Chopra',
  'Imtiaz Ali': 'Imtiaz Ali',
  'Rakesh Roshan': 'Rakesh Roshan',
  'Sibi Malayil': 'Sibi Malayil',
  'Anwar Rasheed': 'Anwar Rasheed',
  'Amal Neerad': 'Amal Neerad',
  'Jeethu Joseph': 'Jeethu Joseph',
  'Dileesh Pothan': 'Dileesh Pothan',
  'Lijo Jose Pellissery': 'Lijo Jose Pellissery',
  'Lokesh Kanagaraj': 'Lokesh Kanagaraj',
  'Gautham Vasudev Menon': 'Gautham Menon',
  'Karthik Subbaraj': 'Karthik Subbaraj',
  'K. S. Ravikumar': 'K. S. Ravikumar',
  'A. R. Murugadoss': 'Murugadoss',
  'Ram Gopal Varma': 'Ram Gopal Varma',
  'Neeraj Pandey': 'Neeraj Pandey',
  'Koratala Siva': 'Koratala Siva',
  'Shoojit Sircar': 'Shoojit Sircar',
  'Hirokazu Kore-eda': 'Kore-eda'
}
const directorCalled = (name) => DIRECTOR_CALLED[name] || String(name).split(' ').filter(Boolean).pop()

const STAR_CALLED = { 'C. Joseph Vijay': 'Vijay', 'Robert Downey Jr.': 'Robert Downey Jr' }

// A line of their own for the ones people love most; everyone else gets the general one.
const DIRECTOR_LINES = {
  'Christopher Nolan': 'You’ve drawn the timeline on a napkin. More than once.',
  'Quentin Tarantino': 'You came for the talking. The rest is a bonus.',
  'Martin Scorsese': 'A voice-over, a freeze frame, the perfect song. Home.',
  'Steven Spielberg': 'You still look up at the sky the way his films taught you to.',
  'Stanley Kubrick': 'Straight down the corridor, right in the centre. You notice.',
  'Denis Villeneuve': 'Huge, quiet and slightly terrifying. Just how you like it.',
  'David Fincher': 'Green light, cold rooms, and you never guessed the ending.',
  'Wes Anderson': 'Everything in the middle, everything in pastel, everyone a bit sad.',
  'Paul Thomas Anderson': 'Difficult people, unforgettable scenes. You wouldn’t change a frame.',
  'Alfred Hitchcock': 'You know the bomb is under the table. That’s the fun.',
  'Francis Ford Coppola': 'It’s not personal. It’s just very, very good.',
  'James Cameron': 'Bigger, deeper, bluer. And you cried at the end.',
  'Ridley Scott': 'Smoke, steel and one very good speech.',
  'Jordan Peele': 'You laughed, you screamed, and you’re still thinking about it.',
  'Damien Chazelle': 'Chasing the dream costs something. You’re fine with that.',
  'Hayao Miyazaki': 'You’d move into any of those kitchens tomorrow.',
  'Makoto Shinkai': 'Nobody draws a sky like that, and nobody misses a train like that.',
  'Akira Kurosawa': 'Rain, mud, seven samurai. Everyone else has been copying since.',
  'Hirokazu Kore-eda': 'A family, a meal, a small silence. It gets you every time.',
  'Bong Joon-ho': 'It starts as one film, ends as another, and you never saw the stairs.',
  'Park Chan-wook': 'Beautiful, brutal, and you can’t look away.',
  'Wong Kar-wai': 'Neon, slow motion and someone who should have said something.',
  'Pedro Almodóvar': 'Red kitchens, big secrets, magnificent women.',
  'Satyajit Ray': 'You know the train scene. You always come back to it.',
  'Mani Ratnam': 'Rain, trains and a song you’ll carry for years.',
  'S. S. Rajamouli': 'Bigger than physics allows, and you stood up and cheered.',
  'S. Shankar': 'One man, one system, and a song that cost more than most films.',
  'Rajkumar Hirani': 'You laughed for two hours and learned something by accident.',
  'Sanjay Leela Bhansali': 'A thousand lamps, one heartbreak. You want every frame on a wall.',
  'Imtiaz Ali': 'Get lost first, fall in love later. You understand completely.',
  'Yash Chopra': 'Chiffon, snow and a love that waits.',
  'Karan Johar': 'It’s all about loving your families, and the wardrobe.',
  'Anurag Kashyap': 'You want the grit, the swearing and the soundtrack.',
  'Vishal Bhardwaj': 'Shakespeare sounds better to you with his music under it.',
  'Priyadarshan': 'Ten people, one misunderstanding, and everybody running.',
  'Lijo Jose Pellissery': 'Chaos, drums and one unbroken shot. You’re all in.',
  'Dileesh Pothan': 'Small town, small lies, and not one false note.',
  'Lokesh Kanagaraj': 'One night, one biryani, one more connected universe.',
  'Vetrimaaran': 'Raw, angry and true. You don’t look away.',
  'Gautham Vasudev Menon': 'A voice-over, a long drive and the one who got away.',
  'Jeethu Joseph': 'You remember exactly where you were on 2 August.'
}

const FAMILIES = {
  Marvel: { tagline: 'You stay for the scene after the credits. Obviously.' },
  DC: { emoji: '🦇', tagline: 'Darker skies, longer capes, better villains.', colors: ['#14213D', '#5C677D'] },
  'Spider-Verse': { emoji: '🕸️', tagline: 'Anyone can wear the mask. You’ve thought about it.', colors: ['#D90429', '#3A0CA3'] },
  'Star Wars': { emoji: '🌟', tagline: 'You have a favourite order to watch them in, and reasons.', colors: ['#0B0B0F', '#FFE81F'] },
  'Harry Potter': { emoji: '🦉', tagline: 'The letter is just late.', colors: ['#740001', '#D3A625'] },
  'The Lord of the Rings': { emoji: '💍', tagline: 'Extended editions only. Yes, all in one day.', colors: ['#1B4332', '#B08968'] },
  'Studio Ghibli': { emoji: '🍃', tagline: 'Wind in the grass, something on the stove, a spirit at the door.', colors: ['#2D6A4F', '#90E0EF'] },
  Pixar: { emoji: '💡', tagline: 'They said it was for children. You cried first.', colors: ['#0077B6', '#FFD60A'] },
  'Disney Animation': { called: 'Disney', emoji: '🏰', tagline: 'You know every word, and you do the voices.', colors: ['#3A86FF', '#FFAFCC'] },
  A24: { emoji: '🔮', tagline: 'Strange, beautiful, and you’re still thinking about the ending.', colors: ['#264653', '#E9C46A'] },
  'Cartoon Saloon': { emoji: '🍀', tagline: 'Old legends, drawn by hand, line by glowing line.', colors: ['#386641', '#F2CC8F'] },
  Drishyam: { emoji: '🚌', tagline: 'You still have the bus tickets. And the receipts.', colors: ['#283618', '#DDA15E'] },
  Baahubali: { emoji: '🏹', tagline: 'You had two years to work out why, and you did.', colors: ['#6A040F', '#FAA307'] },
  'James Bond': { emoji: '🍸', tagline: 'You have a favourite Bond, and it says a lot about you.', colors: ['#0B090A', '#C9A227'] },
  'The Godfather': { emoji: '🌹', tagline: 'Leave everything else. Take the cannoli.', colors: ['#1B1B1E', '#8D0801'] }
}

const LANGUAGES = {
  Hindi: { tagline: 'A story, six songs, an interval. That’s a film.', colors: ['#F72585', '#FF9E00'] },
  Malayalam: { emoji: '🌴', tagline: 'Small stories, enormous writing. You told everyone years ago.', colors: ['#1B4332', '#F4A261'] },
  Tamil: { emoji: '🔥', tagline: 'You know the background score before the hero walks in.', colors: ['#9D0208', '#FFBA08'] },
  Telugu: { emoji: '🎇', tagline: 'Go big, then go bigger. Then the interval.', colors: ['#7B2CBF', '#FFD60A'] },
  Kannada: { emoji: '🎆', tagline: 'You knew it was having its moment before the moment.', colors: ['#D00000', '#FFD60A'] },
  Bengali: { emoji: '📖', tagline: 'Poetry, politics and a long conversation after the film.', colors: ['#7F4F24', '#E9C46A'] },
  Marathi: { emoji: '🎭', tagline: 'Honest stories, great actors, no fuss.', colors: ['#BC3908', '#F6AA1C'] },
  Korean: { emoji: '🌶️', tagline: 'Comedy, tragedy and a twist, sometimes in one scene.', colors: ['#0D1B2A', '#E63946'] },
  Japanese: { emoji: '⛩️', tagline: 'From samurai to sky-high trains, you go wherever it takes you.', colors: ['#BC002D', '#FFB4A2'] },
  French: { emoji: '🥖', tagline: 'Two people talk in a café and it changes your life.', colors: ['#1D3557', '#E5989B'] },
  Italian: { emoji: '🛵', tagline: 'Sunlight, big families and an ending that stays with you.', colors: ['#386641', '#BC4749'] },
  Spanish: { emoji: '💃', tagline: 'Passion, mystery and at least one family secret.', colors: ['#C1121F', '#FFB703'] },
  Cantonese: { emoji: '🏮', tagline: 'Neon streets, honour and the best fights ever filmed.', colors: ['#D90429', '#2B2D42'] }
}

// One cinema and one kind of film, when that is most of it: "Korean Thriller Expert".
export const SCENE_GENRES = {
  Romance: 'Romance', Thriller: 'Thriller', Crime: 'Crime', Horror: 'Horror', Comedy: 'Comedy', Action: 'Action'
}

const REGION_NAMES = {
  'South Asia': 'South Asian Cinema Explorer',
  'East Asia': 'East Asian Cinema Explorer',
  'Southeast Asia': 'Southeast Asian Cinema Explorer',
  Europe: 'European Cinema Explorer',
  'Latin America & Iberia': 'Latin Cinema Explorer',
  'Middle East & Africa': 'Middle East & Africa Explorer',
  India: 'Pan-Indian Film Fan'
}
const REGION_TRAITS = {
  'South Asia': 'South Asian films 🌐', 'East Asia': 'East Asian films 🌐', 'Southeast Asia': 'Southeast Asian films 🌐', Europe: 'European films 🌐',
  'Latin America & Iberia': 'Latin films 🌐', 'Middle East & Africa': 'Middle East & Africa 🌐', India: 'Pan-Indian 🌐'
}

export const starCalled = (name) => STAR_CALLED[name] || name

/** Name, trait chip and (where it has its own) emoji, tagline and colours for a personality about one thing. */
export function focusWords(kind, value) {
  if (kind === 'language') return { name: `${value} Cinema Loyalist`, trait: `${value} cinema 🎟️`, ...LANGUAGES[value] }
  if (kind === 'scene') {
    const [language, genre] = value.split('|')
    return { name: `${language} ${SCENE_GENRES[genre]} Expert`, trait: `${language} ${SCENE_GENRES[genre].toLowerCase()} 🎯` }
  }
  if (kind === 'region') {
    const own = value === 'India' ? { emoji: '🎆', tagline: 'Hindi, Tamil, Malayalam, Telugu… you book the film, not the language.', colors: ['#E85D04', '#118AB2'] } : {}
    return { name: REGION_NAMES[value], trait: REGION_TRAITS[value], ...own }
  }
  if (kind === 'family') {
    const { called = value.replace(/^The /, ''), ...own } = FAMILIES[value] || {}
    return { name: `${called} Faithful`, trait: `${called} fan ${own.emoji || '🦸'}`, ...own }
  }
  if (kind === 'director') {
    const called = directorCalled(value)
    return { name: `${called} Devotee`, trait: `${called} fan 🎬`, ...(DIRECTOR_LINES[value] ? { tagline: DIRECTOR_LINES[value] } : {}) }
  }
  const called = starCalled(value)
  return { name: `${called} Fan Club`, trait: `${called} fan ⭐` }
}
