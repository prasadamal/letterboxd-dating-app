// Films released in 2026, from every kind of cinema, for "My top 10 of 2026" (app/top10). Kept in the app so
// the game opens at once, without waiting for the server. Titles checked on 22-23 Dec 2026 against The Numbers'
// worldwide 2026 chart, IMDb's most popular Indian films of 2026, Outlook India's and Bharatpedia's 2026 lists,
// and the Sight and Sound and Film Stage polls.
//
// `id` goes into the links people share: never change one or use it again for another film; add new films at the end.
// `fame` (1-100) is a rough guess at how many people here have seen it, only used to ask about likelier films first.
// `by` is one name people know the film by; left empty when no source gave one.

/** Which cinema a film belongs to: someone who hasn't seen the first few from one is asked about it less. */
export type Cinema = 'hollywood' | 'horror' | 'family' | 'hindi' | 'malayalam' | 'tamil' | 'telugu' | 'kannada' | 'east-asia' | 'festival'

export type TopFilm = { id: number; title: string; /** For the letter board, when the title is too long for a row. */ short?: string; by?: string; cinema: Cinema; language: string; fame: number }

const film = (id: number, title: string, by: string, cinema: Cinema, language: string, fame: number, short?: string): TopFilm => ({ id, title, short, by: by || undefined, cinema, language, fame })

export const FILMS_2026: TopFilm[] = [
  film(1, 'Spider-Man: Brand New Day', 'Tom Holland', 'hollywood', 'English', 98),
  film(2, 'The Odyssey', 'Christopher Nolan', 'hollywood', 'English', 97),
  film(3, 'Toy Story 5', 'Pixar', 'family', 'English', 80),
  film(4, 'Michael', 'Jaafar Jackson', 'hollywood', 'English', 78),
  film(5, 'The Super Mario Galaxy Movie', 'Nintendo & Illumination', 'family', 'English', 66),
  film(6, 'Avengers: Doomsday', 'Robert Downey Jr.', 'hollywood', 'English', 94),
  film(7, 'The Devil Wears Prada 2', 'Meryl Streep, Anne Hathaway', 'hollywood', 'English', 74),
  film(8, 'Project Hail Mary', 'Ryan Gosling', 'hollywood', 'English', 88),
  film(9, 'The Hunger Games: Sunrise on the Reaping', 'Francis Lawrence', 'hollywood', 'English', 68, 'Sunrise on the Reaping'),
  film(10, 'Minions & Monsters', 'Illumination', 'family', 'English', 60),
  film(11, 'Obsession', 'Curry Barker', 'horror', 'English', 70),
  film(12, 'Resident Evil', 'Zach Cregger', 'horror', 'English', 64),
  film(13, 'Backrooms', 'Kane Parsons', 'horror', 'English', 66),
  film(14, 'Hoppers', 'Pixar', 'family', 'English', 56),
  film(15, 'The Mandalorian and Grogu', 'Pedro Pascal', 'hollywood', 'English', 58),
  film(16, 'Moana', 'Live action', 'family', 'English', 48),
  film(17, 'Disclosure Day', 'Steven Spielberg', 'hollywood', 'English', 62),
  film(18, 'Wuthering Heights', 'Margot Robbie, Jacob Elordi', 'hollywood', 'English', 60),
  film(19, 'Scary Movie', 'The Wayans brothers', 'horror', 'English', 44),
  film(20, 'Scream 7', 'Neve Campbell', 'horror', 'English', 52),
  film(21, 'Dune: Part Three', 'Denis Villeneuve', 'hollywood', 'English', 80),
  film(22, 'GOAT', 'Animated', 'family', 'English', 40),
  film(23, 'Verity', 'Anne Hathaway, Dakota Johnson', 'hollywood', 'English', 46),
  film(24, 'Insidious: Out of the Further', '', 'horror', 'English', 42),
  film(25, 'Clayface', 'DC', 'horror', 'English', 46),
  film(26, 'You Can See Everything', 'Nathan Fielder', 'festival', 'English', 50),
  film(27, 'The Sheep Detectives', 'Hugh Jackman', 'family', 'English', 38),
  film(28, 'Mortal Kombat II', 'Karl Urban', 'hollywood', 'English', 48),
  film(29, 'Supergirl', 'Milly Alcock', 'hollywood', 'English', 56),
  film(30, 'Coyote vs. Acme', 'Looney Tunes', 'family', 'English', 44),
  film(31, 'The End of Oak Street', 'David Robert Mitchell', 'horror', 'English', 32),
  film(32, 'Focker In-Law', 'Ben Stiller, Robert De Niro', 'hollywood', 'English', 34),
  film(33, 'Masters of the Universe', 'He-Man', 'hollywood', 'English', 38),
  film(34, 'Practical Magic 2', 'Sandra Bullock, Nicole Kidman', 'hollywood', 'English', 30),
  film(35, 'The Drama', 'Zendaya, Robert Pattinson', 'hollywood', 'English', 60),
  film(36, 'Street Fighter', '', 'hollywood', 'English', 34),
  film(37, 'Send Help', 'Sam Raimi', 'horror', 'English', 42),
  film(38, 'Lee Cronin’s The Mummy', 'Lee Cronin', 'horror', 'English', 36),
  film(39, 'Evil Dead Burn', '', 'horror', 'English', 38),
  film(40, 'Crime 101', 'Chris Hemsworth, Mark Ruffalo', 'hollywood', 'English', 36),
  film(41, '28 Years Later: The Bone Temple', 'Nia DaCosta', 'horror', 'English', 48),
  film(42, 'The Invite', 'Olivia Wilde', 'festival', 'English', 34),
  film(43, 'Wild Horse Nine', 'Martin McDonagh', 'festival', 'English', 30),
  film(44, 'Digger', 'Tom Cruise', 'hollywood', 'English', 48),
  film(45, 'Mercy', 'Chris Pratt', 'hollywood', 'English', 34),
  film(46, 'Paper Tiger', 'James Gray', 'festival', 'English', 24),
  film(47, 'Reminders of Him', 'From the Colleen Hoover book', 'hollywood', 'English', 32),

  film(48, 'Dhurandhar: The Revenge', 'Ranveer Singh', 'hindi', 'Hindi', 95),
  film(49, 'Ramayana: Part 1', 'Ranbir Kapoor, Sai Pallavi', 'hindi', 'Hindi', 90),
  film(50, 'Hanuman Ansh', 'Vishal Chaturvedi', 'hindi', 'Hindi', 56),
  film(51, 'Main Vaapas Aaunga', 'Imtiaz Ali', 'hindi', 'Hindi', 58),
  film(52, 'Mirzapur: The Movie', 'Pankaj Tripathi, Ali Fazal', 'hindi', 'Hindi', 66),
  film(53, 'Cocktail 2', 'Shahid Kapoor, Kriti Sanon', 'hindi', 'Hindi', 56),
  film(54, 'Border 2', 'Sunny Deol', 'hindi', 'Hindi', 64),
  film(55, 'Bhooth Bangla', 'Akshay Kumar', 'hindi', 'Hindi', 56),
  film(56, 'Drishyam: The Conclusion', 'Ajay Devgn', 'hindi', 'Hindi', 64),

  film(57, 'Drishyam 3', 'Mohanlal', 'malayalam', 'Malayalam', 82),
  film(58, 'Bethlehem Kudumba Unit', 'Nivin Pauly, Mamitha Baiju', 'malayalam', 'Malayalam', 74),
  film(59, 'Vaazha II', 'Biopic of a Billion Bros', 'malayalam', 'Malayalam', 66),
  film(60, 'Aadu 3', 'Midhun Manuel Thomas', 'malayalam', 'Malayalam', 62),
  film(61, 'Patriot', 'Mammootty, Mohanlal', 'malayalam', 'Malayalam', 60),
  film(62, 'Athiradi', 'Tovino Thomas, Basil Joseph', 'malayalam', 'Malayalam', 50),
  film(63, 'I’m Game', 'Dulquer Salmaan', 'malayalam', 'Malayalam', 50),
  film(64, 'Khalifa', 'Prithviraj Sukumaran', 'malayalam', 'Malayalam', 44),
  film(65, 'Thudakkam', '', 'malayalam', 'Malayalam', 38),
  film(66, 'Mohiniyattam', 'Bharathanatyam 2', 'malayalam', 'Malayalam', 36),
  film(67, 'Chatha Pacha', 'The Ring of Rowdies', 'malayalam', 'Malayalam', 36),
  film(68, 'Pradhama Drishtiya Kuttakkar', '', 'malayalam', 'Malayalam', 28),

  film(69, 'Jailer 2', 'Rajinikanth', 'tamil', 'Tamil', 84),
  film(70, 'Karuppu', 'Suriya', 'tamil', 'Tamil', 64),
  film(71, 'Vishwanath & Sons', 'Suriya', 'tamil', 'Tamil', 58),
  film(72, 'Jana Nayagan', 'Vijay', 'tamil', 'Tamil', 70),
  film(73, 'Mandaadi', '', 'tamil', 'Tamil', 40),
  film(74, 'DC', '', 'tamil', 'Tamil', 40),

  film(75, 'Peddi', 'Ram Charan', 'telugu', 'Telugu', 62),
  film(76, 'Mana Shankara Vara Prasad Garu', 'Chiranjeevi, Venkatesh', 'telugu', 'Telugu', 46),
  film(77, 'Irumudi', 'Ravi Teja', 'telugu', 'Telugu', 42),
  film(78, 'The Raja Saab', 'Prabhas', 'telugu', 'Telugu', 52),
  film(79, 'Ustaad Bhagat Singh', 'Pawan Kalyan', 'telugu', 'Telugu', 40),
  film(80, 'Maa Inti Bangaaram', 'Samantha Ruth Prabhu', 'telugu', 'Telugu', 34),
  film(81, 'Anaganaga Oka Raju', 'Naveen Polishetty', 'telugu', 'Telugu', 32),
  film(82, 'Toxic', 'Yash', 'kannada', 'Kannada', 64),
  film(83, 'Premada Oorali', '', 'kannada', 'Kannada', 28),
  film(84, 'KD', 'Dhruva Sarja', 'kannada', 'Kannada', 28),

  film(85, 'Godzilla Minus Zero', 'Takashi Yamazaki', 'east-asia', 'Japanese', 58),
  film(86, 'Hope', 'Na Hong-jin', 'east-asia', 'Korean', 40),
  film(87, 'Colony', 'Yeon Sang-ho', 'east-asia', 'Korean', 38),
  film(88, 'The King’s Warden', '', 'east-asia', 'Korean', 28),
  film(89, 'Pegasus 3', 'Shen Teng', 'east-asia', 'Mandarin', 24),
  film(90, 'Detective Conan: Fallen Angel of the Highway', 'Anime', 'east-asia', 'Japanese', 32, 'Conan: Fallen Angel'),
  film(91, 'The Furious', 'Martial arts', 'east-asia', 'Hong Kong', 26),
  film(92, 'All of a Sudden', 'Ryusuke Hamaguchi', 'festival', 'French, Japanese', 24),
  film(93, 'Fatherland', 'Paweł Pawlikowski', 'festival', 'German', 24),
  film(94, 'Possible Love', 'Lee Chang-dong', 'festival', 'Korean', 24),
  film(95, 'La bola negra', 'Los Javis', 'festival', 'Spanish', 22),
  film(96, 'Tender Loving Care', 'Mike Leigh', 'festival', 'English', 20)
]
