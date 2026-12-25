// Popular Indian films the catalog lacked, December 2026: people searched for films such as "Thugs of Hindostan"
// and found nothing. Every title and year below was checked against Wikipedia's list of that language's films of
// that year (24 Dec 2026). Language is the list's, genre and how well known a film is (1 very, 2 well, 3 fairly)
// are editorial. They are for search, rating, diaries and matching; none joins the daily ten (in_deck false).
// movieCatalog.js appends them with ids from FIRST_ID in this order: only ever add at the end of APPENDED.
const FIRST_ID = 888
const GENRES = { A: 'Action', Ad: 'Adventure', An: 'Animation', C: 'Comedy', Cr: 'Crime', D: 'Drama', F: 'Fantasy', H: 'Horror', M: 'Mystery', Mu: 'Musical', R: 'Romance', S: 'Sci-Fi', T: 'Thriller', W: 'War' }
// Level with the middle of the catalog's own films of that language, so the best known stay first in charts.
const POPULARITY = { 1: 50, 2: 46, 3: 40 }

// 'Title @Genre+level', separated by ' ; '.
const HINDI = {
  1973: 'Bobby @R1 ; Abhimaan @D2 ; Yaadon Ki Baaraat @A2 ; Daag @R3 ; Namak Haraam @D3',
  1978: 'Muqaddar Ka Sikandar @D2 ; Trishul @D2 ; Satyam Shivam Sundaram @R3',
  1980: 'Qurbani @A2 ; Karz @T2 ; Shaan @A2 ; Dostana @D3 ; Khubsoorat @C3',
  1981: 'Umrao Jaan @D2 ; Naseeb @A3 ; Laawaris @D3 ; Chashme Buddoor @C2 ; Ek Duuje Ke Liye @R2 ; Kranti @D3',
  1988: 'Tezaab @A2 ; Shahenshah @A2 ; Khoon Bhari Maang @T3 ; Salaam Bombay! @D2',
  1989: 'ChaalBaaz @C2 ; Chandni @R2 ; Ram Lakhan @A2 ; Parinda @Cr2 ; Tridev @A3',
  1990: 'Agneepath @Cr2 ; Dil @R2 ; Ghayal @A2 ; Aashiqui @R2 ; Baaghi @A3',
  1991: 'Saajan @R2 ; Hum @A2 ; Lamhe @R2 ; Saudagar @D3 ; Sadak @T3 ; Dil Hai Ke Manta Nahin @R2',
  1992: 'Khuda Gawah @D3 ; Jo Jeeta Wohi Sikandar @D1 ; Khiladi @T2 ; Deewana @R2 ; Beta @D3',
  1993: 'Khal Nayak @A2 ; Damini @D2 ; Hum Hain Rahi Pyar Ke @C2 ; Aankhen @C2 ; Gumrah @T3 ; Rudaali @D3',
  1994: 'Mohra @A2 ; Main Khiladi Tu Anari @A2 ; 1942: A Love Story @R2 ; Raja Babu @C2 ; Krantiveer @D2 ; Yeh Dillagi @R3 ; Dilwale @A3 ; Laadla @D3 ; Bandit Queen @D2 ; Suhaag @A3',
  1995: 'Coolie No. 1 @C1 ; Barsaat @R3 ; Akele Hum Akele Tum @D3 ; Raja @R3',
  1996: 'Raja Hindustani @R1 ; Khamoshi: The Musical @D2 ; Agni Sakshi @T3 ; Ghatak @A2 ; Khiladiyon Ka Khiladi @A2 ; Jeet @R3 ; Saajan Chale Sasural @C2 ; Maachis @D3',
  1997: 'Pardes @R2 ; Judwaa @C2 ; Ishq @C2 ; Yes Boss @R2 ; Virasat @D3 ; Gupt: The Hidden Truth @T2 ; Ziddi @A3 ; Hero No. 1 @C2 ; Deewana Mastana @C3 ; Chachi 420 @C1 ; Koyla @A3',
  1998: 'Soldier @A2 ; Ghulam @A2 ; Pyaar To Hona Hi Tha @R2 ; Pyaar Kiya To Darna Kya @R2 ; Bade Miyan Chote Miyan @C2 ; Dulhe Raja @C1 ; Jab Pyaar Kisise Hota Hai @R3 ; China Gate @A3 ; Duplicate @C3 ; Zakhm @D3',
  1999: 'Hum Dil De Chuke Sanam @R1 ; Taal @R1 ; Sarfarosh @A1 ; Hum Saath-Saath Hain @D1 ; Vaastav: The Reality @Cr2 ; Biwi No.1 @C2 ; Haseena Maan Jaayegi @C2 ; Baadshah @C2 ; Hello Brother @C3 ; Mast @R3 ; Sooryavansham @D1 ; Shool @Cr3',
  2000: 'Mission Kashmir @A2 ; Refugee @R2 ; Josh @A2 ; Fiza @D3 ; Har Dil Jo Pyar Karega @R3 ; Dhadkan @R1 ; Kya Kehna @D3 ; Phir Bhi Dil Hai Hindustani @C3 ; Bichhoo @A3 ; Hadh Kar Di Aapne @C3 ; Joru Ka Ghulam @C3 ; Pukar @A3 ; Jungle @T3',
  2001: 'Ajnabee @T2 ; Chandni Bar @D2 ; Aśoka @D2 ; Rehnaa Hai Terre Dil Mein @R1 ; Chori Chori Chupke Chupke @R3 ; Jodi No.1 @C2 ; Tum Bin @R2 ; Indian @A3 ; Ek Rishtaa: The Bond of Love @D3 ; Yaadein @D3 ; Lajja @D3',
  2002: 'Raaz @H1 ; Saathiya @R1 ; Awara Paagal Deewana @C2 ; Humraaz @T2 ; Kaante @Cr2 ; The Legend of Bhagat Singh @D2 ; Aankhen @T2 ; Road @T3 ; Mujhse Dosti Karoge! @R3 ; Mere Yaar Ki Shaadi Hai @R3',
  2003: 'Baghban @D1 ; Chalte Chalte @R2 ; Gangaajal @Cr2 ; Tere Naam @R1 ; Hungama @C1 ; LOC: Kargil @W2 ; Andaaz @R3 ; Jism @T3 ; Ishq Vishk @R2 ; Main Prem Ki Diwani Hoon @R3 ; Bhoot @H1 ; Pinjar @D2 ; Jhankaar Beats @C3',
  2004: 'Dhoom @A1 ; Murder @T2 ; Hulchul @C1 ; Mujhse Shaadi Karogi @C1 ; Lakshya @W1 ; Yuva @D2 ; Hum Tum @R1 ; Khakee @A2 ; Aitraaz @T2 ; Masti @C2 ; Raincoat @D3 ; Ab Tak Chhappan @Cr2 ; Musafir @T3',
  2005: 'Black @D1 ; Parineeta @R2 ; Bunty Aur Babli @C1 ; Sarkar @Cr1 ; No Entry @C1 ; Salaam Namaste @R2 ; Iqbal @D2 ; Page 3 @D2 ; Maine Pyaar Kyun Kiya? @C2 ; Bluffmaster! @C2 ; Garam Masala @C1 ; Apaharan @Cr2 ; Dus @A2 ; Kyaa Kool Hai Hum @C2 ; Hazaaron Khwaishein Aisi @D2 ; Aashiq Banaya Aapne @R3 ; Waqt: The Race Against Time @D2 ; Paheli @F2 ; Mangal Pandey: The Rising @D2',
  2006: 'Don: The Chase Begins Again @A1 ; Fanaa @R1 ; Vivah @R1 ; Malamaal Weekly @C1 ; Bhagam Bhag @C1 ; Chup Chup Ke @C1 ; Gangster: A Love Story @R2 ; Kabhi Alvida Naa Kehna @D1 ; Woh Lamhe... @D3 ; Dor @D2 ; Corporate @D3 ; Taxi No. 9211 @C2 ; 36 China Town @M3 ; Pyaar Ke Side Effects @C3',
  2007: 'Guru @D1 ; Partner @C1 ; Life in a... Metro @D1 ; Dhamaal @C1 ; Heyy Babyy @C2 ; Namastey London @R1 ; Johnny Gaddaar @T2 ; Bheja Fry @C2 ; Ta Ra Rum Pum @D2 ; Saawariya @R3 ; Dhol @C2 ; Awarapan @Cr2 ; Aaja Nachle @D3 ; Laaga Chunari Mein Daag @D3 ; Shootout at Lokhandwala @Cr2',
  2008: 'Rab Ne Bana Di Jodi @R1 ; Rock On!! @D1 ; Jaane Tu... Ya Jaane Na @R1 ; Fashion @D2 ; Race @T1 ; Dostana @C1 ; Jannat @Cr1 ; Singh Is Kinng @C1 ; Golmaal Returns @C2 ; Oye Lucky! Lucky Oye! @C2 ; Bachna Ae Haseeno @R2 ; Aamir @T2 ; Mumbai Meri Jaan @D3 ; Sarkar Raj @Cr2 ; Phoonk @H3 ; Tashan @A3 ; 1920 @H2',
  2009: 'Love Aaj Kal @R1 ; Paa @D1 ; Wanted @A1 ; Kaminey @Cr1 ; Ajab Prem Ki Ghazab Kahani @C1 ; All the Best: Fun Begins @C1 ; De Dana Dan @C2 ; Delhi-6 @D2 ; New York @T2 ; Kambakkht Ishq @C3 ; Billu @D2 ; Luck by Chance @D2 ; Gulaal @D2 ; Rocket Singh: Salesman of the Year @C1 ; Kurbaan @T3',
  2010: 'Once Upon a Time in Mumbaai @Cr1 ; Band Baaja Baaraat @R1 ; Golmaal 3 @C1 ; Raajneeti @D1 ; Housefull @C1 ; Ishqiya @Cr2 ; Love Sex Aur Dhokha @D2 ; Guzaarish @D2 ; Tees Maar Khan @C2 ; Anjaana Anjaani @R2 ; I Hate Luv Storys @R2 ; Karthik Calling Karthik @T2 ; Phas Gaye Re Obama @C3 ; Do Dooni Chaar @C2 ; Khatta Meetha @C2 ; Tere Bin Laden @C2 ; Kites @R3 ; Break Ke Baad @R3',
  2011: 'Singham @A1 ; Bodyguard @A1 ; Ra.One @S1 ; Don 2 @A1 ; The Dirty Picture @D1 ; Ready @C2 ; No One Killed Jessica @Cr1 ; Mere Brother Ki Dulhan @R2 ; Pyaar Ka Punchnama @C1 ; Yamla Pagla Deewana @C2 ; Dhobi Ghat @D3 ; 7 Khoon Maaf @T2 ; Ladies vs Ricky Bahl @R2 ; Shor in the City @Cr2 ; Shaitan @T2 ; Murder 2 @T2 ; Force @A2',
  2012: 'Agneepath @A1 ; Cocktail @R1 ; OMG – Oh My God! @C1 ; Rowdy Rathore @A1 ; Jab Tak Hai Jaan @R1 ; Student of the Year @R1 ; Dabangg 2 @A2 ; Son of Sardaar @C2 ; Bol Bachchan @C2 ; Housefull 2 @C1 ; Talaash: The Answer Lies Within @M1 ; Ishaqzaade @R2 ; Shanghai @T2 ; Ferrari Ki Sawaari @C2 ; Raaz 3: The Third Dimension @H2 ; Jannat 2 @Cr2 ; Players @A3 ; Ek Main Aur Ekk Tu @R2',
  2013: 'Aashiqui 2 @R1 ; Krrish 3 @S1 ; Goliyon Ki Raasleela Ram-Leela @R1 ; Raanjhanaa @R1 ; Kai Po Che! @D1 ; Lootera @R1 ; Fukrey @C1 ; Madras Cafe @T1 ; Dhoom 3 @A1 ; Race 2 @T1 ; Jolly LLB @C1 ; Go Goa Gone @C1 ; Shuddh Desi Romance @R2 ; Ek Thi Daayan @H2 ; D-Day @T1 ; R... Rajkumar @A2 ; Satyagraha @D3',
  2014: '2 States @R1 ; Kick @A1 ; Happy New Year @C1 ; Mardaani @Cr1 ; Humpty Sharma Ki Dulhania @R1 ; Hasee Toh Phasee @R1 ; Singham Returns @A1 ; Ek Villain @T1 ; Gunday @A2 ; Holiday: A Soldier Is Never Off Duty @A1 ; Bang Bang! @A1 ; Heropanti @A2 ; Mary Kom @D1 ; Ankhon Dekhi @D2 ; CityLights @D2 ; Jai Ho @A2 ; Main Tera Hero @C2',
  2015: 'Baby @T1 ; Talvar @Cr1 ; Dil Dhadakne Do @D1 ; Prem Ratan Dhan Payo @R1 ; Dilwale @A1 ; Dum Laga Ke Haisha @R1 ; NH10 @T1 ; ABCD 2 @D2 ; Welcome Back @C1 ; Badlapur @T1 ; Tanu Weds Manu Returns @R1 ; Detective Byomkesh Bakshy! @M1 ; Pyaar Ka Punchnama 2 @C1 ; Manjhi – The Mountain Man @D1 ; Hero @R3 ; Roy @R3 ; Singh Is Bliing @C2 ; Gabbar Is Back @A1 ; Brothers @D2',
  2016: 'Sultan @D1 ; Airlift @T1 ; Rustom @T1 ; Udta Punjab @D1 ; Neerja @D1 ; Dear Zindagi @D1 ; Fan @T1 ; Housefull 3 @C1 ; Aligarh @D2 ; Baaghi @A1 ; Befikre @R2 ; Sanam Teri Kasam @R1 ; Kahaani 2: Durga Rani Singh @T2 ; Nil Battey Sannata @D1 ; Mohenjo Daro @Ad3 ; Happy Bhag Jayegi @C2 ; Ki & Ka @R2',
  2017: 'Tiger Zinda Hai @A1 ; Badrinath Ki Dulhania @R1 ; Raees @Cr1 ; Toilet: Ek Prem Katha @C1 ; Bareilly Ki Barfi @R1 ; Shubh Mangal Saavdhan @C1 ; Golmaal Again @C1 ; Secret Superstar @D1 ; Judwaa 2 @C2 ; Kaabil @T1 ; Jagga Jasoos @Ad1 ; Tubelight @D2 ; Trapped @T1 ; Fukrey Returns @C1 ; Jab Harry Met Sejal @R2 ; Jolly LLB 2 @C1 ; Mom @T1 ; Half Girlfriend @R2 ; Naam Shabana @A2 ; Qarib Qarib Singlle @R1 ; Tumhari Sulu @C1',
  2018: 'Thugs of Hindostan @A1 ; Race 3 @A1 ; Simmba @A1 ; Zero @R1 ; Baaghi 2 @A1 ; Sonu Ke Titu Ki Sweety @C1 ; Raid @T1 ; Gold @D1 ; Satyameva Jayate @A2 ; Dhadak @R1 ; Veere Di Wedding @C2 ; October @D1 ; Pad Man @D1 ; Manto @D2 ; Kedarnath @R1 ; Manmarziyaan @R1 ; Hichki @D1 ; Parmanu: The Story of Pokhran @T1 ; 102 Not Out @C2',
  2019: 'Bharat @D1 ; Good Newwz @C1 ; Housefull 4 @C1 ; Dream Girl @C1 ; Super 30 @D1 ; Bala @C1 ; Kesari @W1 ; Mission Mangal @D1 ; De De Pyaar De @C1 ; Total Dhamaal @C1 ; Luka Chuppi @C1 ; Badla @M1 ; Kalank @R2 ; Panipat @W1 ; Mardaani 2 @Cr1 ; Judgementall Hai Kya @T2 ; Marjaavaan @A2 ; The Sky Is Pink @D1 ; Student of the Year 2 @R2 ; Batla House @T1',
  2020: 'Baaghi 3 @A2 ; Thappad @D1 ; Ludo @C1 ; Dil Bechara @R1 ; Gulabo Sitabo @C1 ; Malang @T1 ; Angrezi Medium @C1 ; Street Dancer 3D @D2 ; Shubh Mangal Zyada Saavdhan @C1 ; Panga @D1 ; Chhapaak @D1 ; Bulbbul @H1 ; Gunjan Saxena: The Kargil Girl @D1 ; Love Aaj Kal @R2 ; Raat Akeli Hai @M1',
  2021: 'Sooryavanshi @A1 ; Mimi @C1 ; 83 @D1 ; Sherni @D1 ; Atrangi Re @R1 ; Haseen Dillruba @T1 ; Bell Bottom @T1 ; Chandigarh Kare Aashiqui @R1 ; Ramprasad Ki Tehrvi @C2 ; Toofaan @D1 ; Dhamaka @T1 ; Antim: The Final Truth @A2 ; Pagglait @C1 ; Rashmi Rocket @D2',
  2022: 'Brahmāstra: Part One – Shiva @F1 ; The Kashmir Files @D1 ; Bhool Bhulaiyaa 2 @C1 ; Darlings @C1 ; Vikram Vedha @A1 ; Jugjugg Jeeyo @C1 ; Laal Singh Chaddha @D1 ; Badhaai Do @C1 ; Bhediya @H1 ; Uunchai @D1 ; Monica, O My Darling @Cr1 ; Samrat Prithviraj @D2 ; Qala @D1 ; Freddy @T1 ; An Action Hero @A1 ; Raksha Bandhan @D2 ; Goodbye @D2 ; Phone Bhoot @C2 ; Chup: Revenge of the Artist @T1',
  2023: 'Dunki @D1 ; Tiger 3 @A1 ; OMG 2 @D1 ; Dream Girl 2 @C1 ; Tu Jhoothi Main Makkaar @R1 ; The Kerala Story @D1 ; Zara Hatke Zara Bachke @R1 ; Adipurush @F1 ; Sam Bahadur @W1 ; Satyaprem Ki Katha @R1 ; Kisi Ka Bhai Kisi Ki Jaan @A2 ; Fukrey 3 @C1 ; Bheed @D2 ; Jaane Jaan @M1 ; Khufiya @T1 ; Three of Us @D1 ; Kho Gaye Hum Kahan @D1 ; Sirf Ek Bandaa Kaafi Hai @D1 ; Ghoomer @D1 ; Bawaal @R2 ; Bholaa @A1',
  2024: 'Fighter @A1 ; Munjya @H1 ; Shaitaan @H1 ; Bhool Bhulaiyaa 3 @C1 ; Singham Again @A1 ; Article 370 @T1 ; Crew @C1 ; Chandu Champion @D1 ; Amar Singh Chamkila @D1 ; Kill @A1 ; Teri Baaton Mein Aisa Uljha Jiya @R1 ; Madgaon Express @C1 ; Merry Christmas @T1 ; Khel Khel Mein @C1 ; Jigra @A1 ; The Sabarmati Report @D2 ; Srikanth @D1 ; Bade Miyan Chote Miyan @A2 ; Maidaan @D1 ; Do Patti @T2 ; Vicky Vidya Ka Woh Wala Video @C2',
  2025: 'Chhaava @D1 ; Sitaare Zameen Par @D1 ; Dhurandhar @A1 ; War 2 @A1 ; Raid 2 @T1 ; Housefull 5 @C1 ; Sky Force @A1 ; Sikandar @A1 ; Kesari Chapter 2 @D1 ; Homebound @D1 ; Superboys of Malegaon @D1 ; Metro... In Dino @D1 ; Jolly LLB 3 @C1 ; Thamma @H1 ; Mahavatar Narsimha @An1 ; Maa @H2 ; Jaat @A1 ; Tere Ishk Mein @R1 ; Haq @D1 ; Deva @A2 ; Param Sundari @R1 ; The Diplomat @T1'
}

const MALAYALAM = {
  1988: 'Vellanakalude Nadu @C1 ; Mukunthetta Sumithra Vilikkunnu @C2 ; Pattanapravesham @C1 ; Ponmuttayidunna Tharavu @C2 ; Aryan @A2',
  1989: 'Varavelpu @D1 ; Oru Vadakkan Veeragatha @D1 ; Mazhavilkavadi @C2 ; Season @Cr3',
  1990: 'Aye Auto @C1 ; Thalayanamanthram @C1 ; Kottayam Kunjachan @C1 ; No. 20 Madras Mail @T1 ; Dr. Pasupathy @C2 ; Iyer the Great @T3',
  1994: 'Commissioner @A1 ; Pingami @T1 ; Minnaram @C1 ; Pavithram @D1 ; Malappuram Haji Mahanaya Joji @C2',
  1998: 'Summer in Bethlehem @R1 ; Punjabi House @C1 ; Harikrishnans @C1 ; Pranayavarnangal @R2 ; Ayal Kadha Ezhuthukayanu @C2',
  2000: 'Thenkasipattanam @C1 ; Valliettan @A1 ; Kochu Kochu Santhoshangal @D2 ; Life Is Beautiful @D3 ; Joker @D3',
  2001: 'Raavanaprabhu @A1 ; Kakkakuyil @C1 ; Ee Parakkum Thalika @C1 ; Dosth @A3 ; Sundara Purushan @C3 ; Praja @A3',
  2002: 'Nandanam @R1 ; Kalyanaraman @C1 ; Yathrakarude Sradhakku @R2 ; Nammal @D2 ; Kunjikoonan @C1 ; Nizhalkuthu @D3',
  2003: 'Balettan @D1 ; Kilichundan Mampazham @C2 ; Chronic Bachelor @C1 ; Thilakkam @C1 ; Swapnakoodu @R1 ; Manassinakkare @D1 ; Pattalam @C2',
  2004: 'Vettam @C1 ; Kaazhcha @D1 ; 4 the People @A1 ; Black @Cr1 ; Mampazhakkalam @D1 ; Natturajavu @A2 ; Perumazhakkalam @D1 ; Vismayathumbathu @M1 ; Runway @A2 ; Sethurama Iyer CBI @M1 ; Akale @D3',
  2005: 'Udayananu Tharam @C1 ; Anandabhadram @H1 ; Achuvinte Amma @D1 ; Naran @D1 ; Kochi Rajavu @A2 ; Thommanum Makkalum @C1 ; Pandippada @C1 ; Chanthupottu @C2 ; Nerariyan CBI @M1 ; Daivanamathil @D3 ; Bharathchandran I.P.S. @A2 ; Rappakal @D1 ; Chandrolsavam @D2',
  2006: 'Keerthi Chakra @W1 ; Rasathanthram @C1 ; Vadakkumnadhan @D1 ; Karutha Pakshikal @D3 ; Achanurangatha Veedu @D2 ; Chess @T3 ; Thuruppu Gulan @C2 ; Notebook @D1 ; Madhuchandralekha @C3',
  2007: 'Hallo @C1 ; Katha Parayumpol @D1 ; Mayavi @C1 ; Arabikkatha @D1 ; Vinodayathra @C1 ; Paradesi @D2 ; Kaiyoppu @D2 ; Naalu Pennungal @D3',
  2008: 'Annan Thambi @C1 ; Madampi @A1 ; Thirakkatha @D1 ; Innathe Chintha Vishayam @D2 ; Veruthe Oru Bharya @D1 ; Mulla @A3 ; Thalappavu @D2 ; Lollipop @T3 ; Minnaminnikoottam @D2 ; Kurukshetra @W2',
  2009: 'Neelathamara @R1 ; Evidam Swargamanu @D1 ; Ritu @D1 ; Bhramaram @T1 ; Loudspeaker @C1 ; Passenger @T1 ; Bhagyadevatha @D1 ; 2 Harihar Nagar @C1 ; Puthiya Mukham @A1 ; Sagar Alias Jacky Reloaded @A1 ; Makante Achan @D2 ; Ivar Vivahitharayal @C1 ; Daddy Cool @C2 ; Robin Hood @T3',
  2010: 'Pranchiyettan & the Saint @C1 ; Malarvaadi Arts Club @D1 ; Best Actor @C1 ; Elsamma Enna Aankutty @C1 ; Cocktail @T1 ; Marykkundoru Kunjaadu @C1 ; Anwar @A1 ; Pokkiri Raja @A1 ; Shikkar @T1 ; Kutty Srank @D2 ; Kaaryasthan @C2 ; Apoorvaragam @T2 ; Kadha Thudarunnu @D1 ; Mummy & Me @D2 ; Happy Husbands @C2',
  2011: "Salt N' Pepper @R1 ; Urumi @Ad1 ; Chaappa Kurishu @T1 ; Beautiful @D1 ; Indian Rupee @D1 ; Christian Brothers @A2 ; Seniors @C1 ; Makeup Man @C1 ; Pranayam @R1 ; Khaddama @D1 ; Snehaveedu @D2 ; Rathinirvedam @D3 ; City of God @Cr1 ; Melvilasom @D2",
  2012: 'Diamond Necklace @R1 ; Ayalum Njanum Thammil @D1 ; Spirit @D1 ; Second Show @Cr1 ; Run Babby Run @T1 ; Mayamohini @C1 ; Mallu Singh @A2 ; My Boss @C1 ; Trivandrum Lodge @C2 ; Grandmaster @T1 ; Da Thadiya @C2 ; Ordinary @C1 ; Theevram @T2 ; Ee Adutha Kaalathu @D1 ; Friday @D3',
  2013: 'Neram @C1 ; Neelakasham Pachakadal Chuvanna Bhoomi @Ad1 ; Annayum Rasoolum @R1 ; ABCD: American-Born Confused Desi @C1 ; Zachariayude Garbhinikal @C2 ; Left Right Left @D1 ; Romans @C1 ; Philips and the Monkey Pen @D1 ; Sound Thoma @C2 ; Immanuel @D1 ; Shutter @T1 ; Ezhu Sundara Rathrikal @C2 ; Celluloid @D1 ; 5 Sundarikal @D1',
  2014: '1983 @D1 ; How Old Are You @D1 ; Iyobinte Pusthakam @D1 ; Varsham @D1 ; Vellimoonga @C1 ; Sapthamashree Thaskaraha @C1 ; 7th Day @T1 ; Njaan @D3 ; Munnariyippu @T1 ; Ring Master @C2 ; Vikramadithyan @D1 ; Mr. Fraud @T2 ; Tamaar Padaar @C3 ; Homely Meals @C3 ; Happy Journey @D2',
  2015: 'Pathemari @D1 ; Kunjiramayanam @C1 ; Bhaskar the Rascal @C1 ; Amar Akbar Anthony @C1 ; Su.. Su... Sudhi Vathmeekam @C1 ; Kohinoor @C2 ; Two Countries @C1 ; Mili @D1 ; Picket 43 @W1 ; Anarkali @R1 ; Oru Second Class Yathra @C2 ; Rani Padmini @D1 ; Fireman @T2 ; Life of Josutty @D2 ; Lord Livingstone 7000 Kandi @F2 ; Chandrettan Evideya @C1',
  2016: 'Kali @T1 ; Jacobinte Swargarajyam @D1 ; Oppam @T1 ; Anuraga Karikkin Vellam @R1 ; Kattappanayile Rithwik Roshan @C1 ; Guppy @D1 ; Aanandam @C1 ; Kismath @R1 ; Kasaba @A2 ; Oozham @A2 ; Paavada @C2 ; Puthiya Niyamam @T1 ; King Liar @C1 ; Leela @D2 ; Ann Maria Kalippilaanu @C1',
  2017: 'Take Off @T1 ; Mayaanadhi @R1 ; Parava @D1 ; The Great Father @T1 ; Ezra @H1 ; Ramaleela @T1 ; Sunday Holiday @R1 ; C/O Saira Banu @D1 ; Adam Joan @T1 ; Aadu 2 @C1 ; Udaharanam Sujatha @D1 ; Villain @T1 ; Munthirivallikal Thalirkkumbol @D1 ; Rakshadhikari Baiju Oppu @C1 ; Comrade in America @R1 ; Njandukalude Naattil Oridavela @D1 ; Jomonte Suvisheshangal @D1 ; Varnyathil Aashanka @C1 ; Solo @D2 ; Velipadinte Pusthakam @C2 ; Masterpiece @A2',
  2018: 'Njan Prakashan @C1 ; Koode @D1 ; Joseph @T1 ; Theevandi @C1 ; Aravindante Athidhikal @D1 ; Captain @D1 ; Kayamkulam Kochunni @Ad1 ; Odiyan @F1 ; Abrahaminte Santhathikal @T1 ; Poomaram @Mu2 ; Aadhi @A1 ; Eeda @R1 ; Iblis @F2 ; Padayottam @C1 ; Carbon @Ad1 ; Hey Jude @R1 ; Street Lights @T2 ; Neeli @H3',
  2019: 'Uyare @D1 ; Thanneer Mathan Dinangal @C1 ; Luca @R1 ; Moothon @D1 ; Love Action Drama @C1 ; Vikruthi @D1 ; Porinju Mariam Jose @A1 ; June @R1 ; Ambili @C1 ; Kettyolaanu Ente Malakha @D1 ; Vijay Superum Pournamiyum @R1 ; Madhura Raja @A1 ; Kakshi: Amminippilla @C2 ; Pathinettam Padi @D2 ; Oru Yamandan Premakadha @C1 ; Mamangam @W1 ; Irupathiyonnaam Noottaandu @A2 ; Ittymaani: Made in China @C1',
  2020: 'Anjaam Pathiraa @T1 ; Varane Avashyamund @D1 ; Kappela @T1 ; C U Soon @T1 ; Halal Love Story @C1 ; Forensic @T1 ; Shylock @A1 ; Sufiyum Sujatayum @R1 ; Maniyarayile Ashokan @R1 ; Big Brother @A2 ; Gauthamante Radham @C2 ; Kilometers and Kilometers @C1',
  2021: "Nayattu @T1 ; Home @D1 ; The Priest @H1 ; Kurup @Cr1 ; Malik @Cr1 ; Kala @T1 ; Marakkar: Lion of the Arabian Sea @W1 ; Operation Java @T1 ; Cold Case @H1 ; Kuruthi @T1 ; Irul @T1 ; Vellam @D1 ; Aarkkariyam @T1 ; Sara's @D1 ; Bhramam @T1 ; Kaanekkaane @D1 ; One @D1 ; Ajagajantharam @A1 ; Jan.E.Man @C1",
  2022: 'Hridayam @R1 ; Jana Gana Mana @T1 ; Kaduva @A1 ; Malikappuram @D1 ; Pada @T1 ; Palthu Janwar @C1 ; Kaapa @A1 ; Mukundan Unni Associates @C1 ; CBI 5: The Brain @M1 ; Dear Friend @D1 ; Puzhu @D1 ; Naaradan @T1 ; Bhoothakaalam @H1 ; Bro Daddy @C1 ; Super Sharanya @C1 ; Aaraattu @A1 ; Kooman @T1 ; Appan @D1 ; Theerppu @T2 ; Ariyippu @D1',
  2023: 'Neru @D1 ; Iratta @T1 ; Neelavelicham @H1 ; Madhura Manohara Moham @C1 ; Pachuvum Athbutha Vilakkum @D1 ; Kaathal – The Core @D1 ; Falimy @C1 ; King of Kotha @A1 ; Garudan @T1 ; Voice of Sathyanathan @C1 ; Purusha Pretham @C1 ; Thankam @Cr1 ; Pranaya Vilasam @R1 ; Kasargold @T1 ; Nadikalil Sundari Yamuna @C1 ; Christopher @A1 ; Phoenix @H2 ; Valatty @Ad2',
  2024: "Abraham Ozler @T1 ; Varshangalkku Shesham @D1 ; Guruvayoor Ambalanadayil @C1 ; ARM @F1 ; Golam @M1 ; Thalavan @T1 ; Malaikottai Vaaliban @F1 ; Anweshippin Kandethum @M1 ; Turbo @A1 ; Vaazha: Biopic of a Billion Boys @C1 ; Marco @A1 ; Pani @T1 ; Sookshmadarshini @M1 ; Bougainvillea @T1 ; Rifle Club @A1 ; Nunakkuzhi @C1 ; Anchakkallakokkan @T1 ; Mura @A1 ; Barroz @F1 ; Level Cross @T1",
  2025: "Lokah Chapter 1: Chandra @F1 ; Officer on Duty @T1 ; Hridayapoorvam @D1 ; Alappuzha Gymkhana @C1 ; Ponman @D1 ; Diés Iraé @H1 ; Narivetta @T1 ; Rekhachithram @M1 ; Bazooka @T1 ; Kalamkaval @T1 ; Dominic and the Ladies' Purse @M1 ; Ronth @T1 ; Eko @M1 ; Maranamass @C1 ; Identity @T1"
}

const TAMIL = {
  1989: 'Apoorva Sagodharargal @A1 ; Karakattakkaran @C1 ; Rajadhi Raja @A2 ; Mappillai @A2 ; Siva @A3',
  1992: 'Annaamalai @D1 ; Mannan @A2 ; Chinna Gounder @D2 ; Pandian @A3 ; Singaravelan @C2',
  1998: 'Jeans @R1 ; Priyamudan @R3 ; Kadhal Mannan @R2 ; Natpukkaga @D2',
  1999: 'Vaalee @T1 ; Kadhalar Dhinam @R1 ; Amarkkalam @A1 ; Thulladha Manamum Thullum @R1 ; Nenjinile @A3',
  2000: 'Hey Ram @D1 ; Mugavaree @D1 ; Kandukondain Kandukondain @R1 ; Thenali @C1 ; Kushi @R1 ; Rhythm @D1 ; Vaanathaippola @D2 ; Priyamaanavale @R2 ; Bharathi @D2',
  2001: 'Friends @C1 ; Minnale @R1 ; Dheena @A1 ; Nandha @D1 ; Aalavandhan @T1 ; Shahjahan @R2 ; Badri @A2 ; Kasi @D2 ; Citizen @A2 ; 12B @R1 ; Poovellam Un Vasam @R2',
  2002: 'Baba @A1 ; Gemini @A1 ; Run @A1 ; Pammal K. Sambandam @C1 ; Youth @R2 ; Thulluvadho Ilamai @D2 ; Azhagi @D1 ; Villain @A2 ; April Maadhathil @R2 ; Bagavathi @A2',
  2003: 'Saamy @A1 ; Dhool @A1 ; Thirumalai @A1 ; Boys @C1 ; Kaadhal Kondein @T1 ; Jayam @R1 ; Iyarkai @R2 ; Parthiban Kanavu @R2 ; Thiruda Thirudi @C1 ; Vaseegara @C1 ; Lesa Lesa @R3',
  2004: '7G Rainbow Colony @R1 ; Autograph @D1 ; M. Kumaran Son of Mahalakshmi @A1 ; Kaadhal @R1 ; Manmadhan @T1 ; Aayutha Ezhuthu @D1 ; Virumaandi @D1 ; Attagasam @A1 ; Madhurey @A2 ; Perazhagan @D1 ; Sullan @A3 ; Chellamae @T2',
  2005: 'Chandramukhi @H1 ; Thirupaachi @A1 ; Sivakasi @A1 ; Sandakozhi @A1 ; Kanda Naal Mudhal @R1 ; Thavamai Thavamirundhu @D1 ; Mumbai Xpress @C2 ; Ullam Ketkumae @R1 ; Raam @T1 ; Sachein @R1 ; Thotti Jaya @A1 ; Aaru @A1 ; Majaa @C2 ; Arinthum Ariyamalum @D1',
  2006: 'Varalaru @D1 ; Imsai Arasan 23rd Pulikecei @C1 ; Thiruvilaiyaadal Aarambam @C1 ; Pudhupettai @Cr1 ; Em Magan @D1 ; Sillunu Oru Kaadhal @R1 ; Veyil @D1 ; Vallavan @R1 ; Thimiru @A1 ; Chithiram Pesuthadi @R1 ; Pattiyal @Cr1 ; Unakkum Enakkum @R1',
  2007: 'Pokkiri @A1 ; Paruthiveeran @D1 ; Chennai 600028 @C1 ; Mozhi @R1 ; Kattradhu Thamizh @D1 ; Unnale Unnale @R1 ; Azhagiya Tamil Magan @A2 ; Evano Oruvan @D2 ; Pachaikili Muthucharam @T1 ; Vel @A1 ; Satham Podathey @T2 ; Kalloori @D2 ; Kireedam @A2',
  2008: 'Anjathe @Cr1 ; Yaaradi Nee Mohini @R1 ; Kuruvi @A2 ; Santosh Subramaniam @C1 ; Poi Solla Porom @C2 ; Saroja @T1 ; Abhiyum Naanum @D1 ; Bheemaa @A2 ; Jayamkondaan @A2 ; Arai En 305-il Kadavul @F2 ; Poo @R2 ; Raman Thediya Seethai @R3 ; Kuselan @D2',
  2009: 'Ayan @A1 ; Naadodigal @D1 ; Siva Manasula Sakthi @C1 ; Pasanga @D1 ; Unnaipol Oruvan @T1 ; Vennila Kabadi Kuzhu @D1 ; Naan Kadavul @D1 ; Yavarum Nalam @H1 ; Aadhavan @A1 ; Vettaikaaran @A1 ; Padikkadavan @A1 ; Achchamundu! Achchamundu! @T2 ; Eeram @H1 ; Peranmai @A1 ; Renigunta @Cr1 ; Kanthaswamy @A1 ; Villu @A2',
  2010: 'Boss Engira Bhaskaran @C1 ; Singam @A1 ; Madrasapattinam @R1 ; Paiyaa @R1 ; Mynaa @R1 ; Angadi Theru @D1 ; Raavanan @A1 ; Tamizh Padam @C1 ; Manmadan Ambu @C1 ; Naan Mahaan Alla @A1 ; Kalavani @C1 ; Goa @C1 ; Sura @A2 ; Nandalala @D1 ; Uthamaputhiran @C1 ; Theeradha Vilaiyattu Pillai @C2',
  2011: 'Deiva Thirumagal @D1 ; 7 Aum Arivu @S1 ; Ko @T1 ; Engaeyum Eppothum @R1 ; Siruthai @A1 ; Mayakkam Enna @D1 ; Aaranya Kaandam @Cr1 ; Velayudham @A1 ; Kaavalan @C1 ; Vaagai Sooda Vaa @D1 ; Avan Ivan @D1 ; Mouna Guru @T1 ; Yuddham Sei @T1 ; Osthe @A2 ; Azhagarsamiyin Kuthirai @D1 ; Payanam @T1',
  2012: 'Nanban @C1 ; Oru Kal Oru Kannadi @C1 ; Attakathi @C1 ; Naduvula Konjam Pakkatha Kaanom @C1 ; Neethaane En Ponvasantham @R1 ; Maattrraan @A1 ; Kumki @R1 ; 3 @R1 ; Billa II @A1 ; Marina @D2 ; Kadhalil Sodhappuvadhu Yeppadi @R1 ; Vazhakku Enn 18/9 @Cr1 ; Vettai @A1 ; Saguni @C2 ; Podaa Podi @R1 ; Sundarapandian @C1 ; Kalakalappu @C1 ; Dhoni @D1',
  2013: 'Arrambam @A1 ; Singam II @A1 ; Paradesi @D1 ; Varuthapadatha Valibar Sangam @C1 ; Thalaivaa @A1 ; Onaayum Aattukkuttiyum @T1 ; Maryan @R1 ; Ethir Neechal @C1 ; Thanga Meenkal @D1 ; Moodar Koodam @C1 ; Kedi Billa Killadi Ranga @C1 ; Kadal @R1 ; Pandiya Naadu @A1 ; Biriyani @T1 ; Idharkuthane Aasaipattai Balakumara @C1 ; Kalyana Samayal Saadham @R1 ; Haridas @D1 ; Irandaam Ulagam @F1 ; Theeya Velai Seiyyanum Kumaru @C1',
  2014: 'Velaiilla Pattadhari @D1 ; Madras @D1 ; Veeram @A1 ; Jilla @A1 ; Goli Soda @D1 ; Maan Karate @C1 ; Cuckoo @R1 ; Sathuranga Vettai @T1 ; Mundasupatti @C1 ; Kaaviya Thalaivan @D1 ; Lingaa @A1 ; Kochadaiiyaan @An1 ; Anjaan @A1 ; Vaayai Moodi Pesavum @C1 ; Yaamirukka Bayamey @H1 ; Pisaasu @H1 ; Thegidi @T1 ; Aranmanai @H1 ; Naan Sigappu Manithan @T1',
  2015: 'I @T1 ; O Kadhal Kanmani @R1 ; Thani Oruvan @T1 ; Yennai Arindhaal @T1 ; Vedalam @A1 ; Papanasam @T1 ; Kaaka Muttai @D1 ; Maari @A1 ; Naanum Rowdy Dhaan @C1 ; Indru Netru Naalai @S1 ; Demonte Colony @H1 ; Puli @F2 ; Anegan @R1 ; Kanchana 2 @H1 ; Thoongaa Vanam @T1 ; Uttama Villain @D1 ; Maya @H1 ; 36 Vayadhinile @D1 ; Masss @H1 ; Bhooloham @D2 ; Thanga Magan @D1 ; Komban @A1',
  2016: '24 @S1 ; Irudhi Suttru @D1 ; Kodi @T1 ; Remo @R1 ; Joker @D1 ; Achcham Yenbadhu Madamaiyada @T1 ; Dhuruvangal Pathinaaru @T1 ; Iraivi @D1 ; Rajini Murugan @C1 ; Sethupathi @A1 ; Pichaikkaran @D1 ; Kaadhalum Kadandhu Pogum @R1 ; Iru Mugan @A1 ; Aandavan Kattalai @C1 ; Rekka @A2 ; Kutrame Thandanai @T1 ; Dharma Durai @D1 ; Uriyadi @T1',
  2017: 'Theeran Adhigaaram Ondru @A1 ; Meesaya Murukku @C1 ; Vivegam @A1 ; Kaatru Veliyidai @R1 ; Aramm @D1 ; Velaikkaran @D1 ; Pa. Paandi @D1 ; Bairavaa @A1 ; Thupparivaalan @M1 ; 8 Thottakkal @T1 ; Kurangu Bommai @T1 ; Oru Kidayin Karunai Manu @C1 ; Si3 @A1 ; Bogan @T1 ; Lens @T1 ; Velaiilla Pattadhari 2 @C1',
  2018: 'Sarkar @A1 ; Kaala @D1 ; Kolamaavu Kokila @C1 ; Irumbu Thirai @T1 ; Thaanaa Serndha Koottam @C1 ; Chekka Chivantha Vaanam @Cr1 ; Pyaar Prema Kaadhal @R1 ; Imaikkaa Nodigal @T1 ; Kadaikutty Singam @A1 ; Merku Thodarchi Malai @D1 ; Kaatrin Mozhi @C1 ; Adanga Maru @A1 ; Maari 2 @A1 ; Tik Tik Tik @S1 ; Tamizh Padam 2 @C1 ; Seethakaathi @D1 ; Junga @C2 ; Kanaa @D1',
  2019: 'Bigil @A1 ; Nerkonda Paarvai @D1 ; Comali @C1 ; Game Over @T1 ; Oththa Seruppu Size 7 @T1 ; Namma Veettu Pillai @D1 ; Thadam @T1 ; Enai Noki Paayum Thota @R1 ; Kanchana 3 @H1 ; LKG @C1 ; Peranbu @D1 ; Monster @C1 ; House Owner @D1 ; K.D. @D1 ; Mehandi Circus @R1 ; NGK @A1 ; Kaappaan @A1 ; Hero @A1 ; Kolaigaran @T1',
  2020: 'Oh My Kadavule @R1 ; Kannum Kannum Kollaiyadithaal @T1 ; Darbar @A1 ; Psycho @T1 ; Ponmagal Vandhal @D1 ; Penguin @T1 ; Mookuthi Amman @C1 ; Pattas @A1 ; Andhaghaaram @H1 ; Dharala Prabhu @C1 ; Naan Sirithal @C2',
  2021: 'Karnan @D1 ; Sarpatta Parambarai @D1 ; Doctor @C1 ; Maanaadu @S1 ; Annaatthe @A1 ; Mandela @C1 ; Jagame Thandhiram @A1 ; Sulthan @A1 ; Eeswaran @A2 ; Aranmanai 3 @H2 ; Vinodhaya Sitham @F1 ; Netrikann @T1 ; Thalaivii @D1 ; Writer @D1 ; Rocky @A1',
  2022: 'Beast @A1 ; Thiruchitrambalam @R1 ; Don @C1 ; Valimai @A1 ; Cobra @T1 ; Sardar @T1 ; Vendhu Thanindhathu Kaadu @Cr1 ; Gargi @D1 ; Etharkkum Thunindhavan @A1 ; Mahaan @Cr1 ; Viruman @A1 ; Kaathuvaakula Rendu Kaadhal @R1 ; Kadaisi Vivasayi @D1 ; Taanakkaran @D1 ; Naane Varuvean @T1 ; Iravin Nizhal @D1 ; Natchathiram Nagargiradhu @R1 ; Rocketry: The Nambi Effect @D1 ; Nenjuku Needhi @Cr1',
  2023: 'Leo @A1 ; Thunivu @A1 ; Varisu @D1 ; Viduthalai: Part 1 @D1 ; Ponniyin Selvan: II @D1 ; Maamannan @D1 ; Maaveeran @F1 ; Mark Antony @S1 ; Good Night @R1 ; Chithha @T1 ; Jigarthanda DoubleX @A1 ; Vaathi @D1 ; Por Thozhil @T1 ; Parking @T1 ; Dada @D1 ; Pathu Thala @A1 ; Yaathisai @W1 ; Ayothi @D1 ; Kannagi @D2 ; DD Returns @H1 ; Iraivan @T2 ; Irugapatru @D1',
  2024: 'The Greatest of All Time @A1 ; Vettaiyan @A1 ; Raayan @A1 ; Captain Miller @A1 ; Ayalaan @S1 ; Lubber Pandhu @D1 ; Meiyazhagan @D1 ; Thangalaan @Ad1 ; Aranmanai 4 @H1 ; Garudan @A1 ; Indian 2 @A1 ; Viduthalai Part 2 @D1 ; Kanguva @F1 ; Lover @R1 ; Star @D1 ; Vaazhai @D1 ; Kottukkaali @D1 ; J Baby @D2 ; Demonte Colony 2 @H1 ; Black @S1 ; Nirangal Moondru @T2',
  2025: 'Good Bad Ugly @A1 ; Dragon @C1 ; Tourist Family @C1 ; Coolie @A1 ; Thug Life @A1 ; Retro @A1 ; Vidaamuyarchi @T1 ; Dude @R1 ; Bison Kaalamaadan @D1 ; Idli Kadai @D1 ; Madharaasi @A1 ; Thalaivan Thalaivii @C1 ; 3BHK @D1 ; Veera Dheera Sooran: Part 2 @A1 ; Kudumbasthan @C1 ; Maaman @D1 ; Madha Gaja Raja @C1 ; Maareesan @T1'
}

const TELUGU = {
  1989: 'Siva @A1 ; Prema @R2',
  1991: 'Kshana Kshanam @T1 ; Aditya 369 @S1 ; Gang Leader @A1 ; Seetharamaiah Gari Manavaralu @D1 ; Rowdy Alludu @A2',
  1998: 'Tholi Prema @R1 ; Choodalani Vundi @A1 ; Bavagaru Bagunnara? @C1 ; Suswagatham @R2 ; Antahpuram @T1',
  2001: 'Kushi @R1 ; Murari @D1 ; Narasimha Naidu @A1 ; Student No. 1 @A1',
  2002: 'Nuvve Nuvve @R1 ; Aadi @A1 ; Idiot @A1 ; Khadgam @D1 ; Santosham @D1 ; Nuvvu Leka Nenu Lenu @R2 ; Jayam @R1',
  2003: 'Tagore @A1 ; Gangotri @R2 ; Amma Nanna O Tamila Ammayi @A1 ; Aithe @T1 ; Johnny @A2 ; Dil @A1 ; Sivamani @A1 ; Missamma @D2 ; Vasantham @D2',
  2004: 'Varsham @A1 ; Malliswari @C1 ; Shankar Dada M.B.B.S. @C1 ; Anand @R1 ; Mass @A1 ; Samba @A2 ; Gudumba Shankar @A2 ; Arjun @A1 ; Sye @A1 ; Venky @C1 ; Anji @F1',
  2005: 'Chatrapathi @A1 ; Nuvvostanante Nenoddantana @R1 ; Jai Chiranjeeva @A2 ; Bunny @A1 ; Super @A1 ; Bhadra @A1 ; Sankranthi @D2',
  2006: 'Vikramarkudu @A1 ; Godavari @R1 ; Lakshmi @A1 ; Happy @R1 ; Stalin @A1 ; Rakhi @A1 ; Sainikudu @A2 ; Sri Ramadasu @D1 ; Style @D2 ; Pournami @A2 ; Annavaram @A2',
  2007: 'Dhee @C1 ; Desamuduru @A1 ; Tulasi @A1 ; Yamadonga @F1 ; Lakshyam @A1 ; Chirutha @A1 ; Aadavari Matalaku Arthale Verule @R1 ; Munna @A2 ; Athidhi @A2 ; Anasuya @T1 ; Mantra @H1 ; Chandamama @R1',
  2008: 'Jalsa @A1 ; Ready @C1 ; Gamyam @D1 ; Ashta Chamma @C1 ; Kotha Bangaru Lokam @R1 ; Parugu @R1 ; Kantri @A2 ; Krishna @A1 ; Chintakayala Ravi @C2 ; King @A1 ; Bujjigadu @A1 ; Vinayakudu @R1 ; Avakai Biryani @D2',
  2009: 'Arundhati @H1 ; Kick @A1 ; Arya 2 @R1 ; Billa @A1 ; Konchem Ishtam Konchem Kashtam @R1 ; Oy! @R1 ; Current @R3 ; Ganesh @D2 ; Ek Niranjan @A2 ; Baanam @D2 ; Josh @D2',
  2010: 'Ye Maaya Chesave @R1 ; Vedam @D1 ; Leader @D1 ; Simha @A1 ; Khaleja @A1 ; Brindavanam @R1 ; Maryada Ramanna @C1 ; Orange @R1 ; Prasthanam @D1 ; Darling @R1 ; Adhurs @C1 ; Don Seenu @C1 ; Varudu @A2 ; Ragada @A2',
  2011: 'Dookudu @A1 ; Mirapakay @A1 ; Mr. Perfect @R1 ; 100% Love @R1 ; Ala Modalaindi @R1 ; Badrinath @A2 ; Rajanna @D1 ; Oosaravelli @A1 ; Sri Rama Rajyam @D1 ; Panjaa @A1 ; Solo @R1 ; Kandireega @C1 ; Pilla Zamindar @C1',
  2012: 'Businessman @Cr1 ; Julayi @A1 ; Ishq @R1 ; Racha @A1 ; Rebel @A2 ; Cameraman Gangatho Rambabu @A1 ; Life Is Beautiful @D1 ; Sudigadu @C1 ; Ee Rojullo @R1 ; Dhammu @A2 ; Krishnam Vande Jagadgurum @D1 ; Shirdi Sai @D2 ; Andala Rakshasi @R1 ; Yeto Vellipoyindhi Manasu @R1 ; Routine Love Story @R2',
  2013: 'Mirchi @A1 ; Seethamma Vakitlo Sirimalle Chettu @D1 ; Gunde Jaari Gallanthayyinde @R1 ; Swamy Ra Ra @C1 ; Venkatadri Express @C1 ; Baadshah @A1 ; Naayak @A1 ; Iddarammayilatho @A1 ; Balupu @A1 ; Ramayya Vasthavayya @A2 ; Prema Katha Chitram @H1 ; Uyyala Jampala @R1 ; Anthaka Mundu Aa Tarvatha @R1',
  2014: 'Race Gurram @A1 ; Manam @F1 ; Yevadu @A1 ; Legend @A1 ; Drushyam @T1 ; Karthikeya @M1 ; Run Raja Run @C1 ; 1: Nenokkadine @T1 ; Oohalu Gusagusalade @R1 ; Aagadu @A1 ; Power @A1 ; Loukyam @C1 ; Govindudu Andarivadele @D1 ; Rowdy @A2 ; Chandamama Kathalu @D1 ; Mukunda @D2 ; Rabhasa @A2',
  2015: 'Temper @A1 ; S/O Satyamurthy @D1 ; Kanche @W1 ; Bhale Bhale Magadivoy @C1 ; Yevade Subramanyam @D1 ; Bruce Lee: The Fighter @A2 ; Rudhramadevi @D1 ; Gopala Gopala @C1 ; Cinema Choopistha Mava @R1 ; Kumari 21F @R1 ; Subramanyam for Sale @R1 ; Malli Malli Idi Rani Roju @R1 ; Surya vs Surya @R1 ; Kick 2 @A2',
  2016: 'Janatha Garage @A1 ; Nannaku Prematho @T1 ; Sarrainodu @A1 ; A Aa @R1 ; Oopiri @D1 ; Dhruva @T1 ; Nenu Sailaja @R1 ; Ekkadiki Pothavu Chinnavada @F1 ; Krishna Gaadi Veera Prema Gaadha @R1 ; Soggade Chinni Nayana @F1 ; Gentleman @T1 ; Sardaar Gabbar Singh @A2 ; Brahmotsavam @D2 ; Kalyana Vaibhogame @R1 ; Jyo Achyutananda @D1 ; Appatlo Okadundevadu @Cr1 ; Majnu @R1 ; Premam @R1',
  2017: 'Khaidi No. 150 @A1 ; Ninnu Kori @R1 ; Nene Raju Nene Mantri @D1 ; Duvvada Jagannadham @A1 ; Middle Class Abbayi @C1 ; Gautamiputra Satakarni @W1 ; Jai Lava Kusa @A1 ; Ghazi @W1 ; Shatamanam Bhavati @D1 ; Spyder @T1 ; Mental Madhilo @R1 ; Raja the Great @C1 ; Hello @R1 ; PSV Garuda Vega @A1 ; Katamarayudu @A2 ; Anando Brahma @H1 ; Ami Thumi @C1 ; Vunnadhi Okate Zindagi @D1',
  2018: 'Aravinda Sametha Veera Raghava @A1 ; RX 100 @R1 ; Tholi Prema @R1 ; Chi La Sow @R1 ; Taxiwaala @C1 ; Sammohanam @R1 ; Hello Guru Prema Kosame @R1 ; Awe @T1 ; Antariksham 9000 KMPH @S1 ; Naa Peru Surya @A1 ; Agnyaathavaasi @A2 ; Chalo @R1 ; Devadas @C1 ; Shailaja Reddy Alludu @C1 ; Padi Padi Leche Manasu @R1 ; Bhaagamathie @H1',
  2019: "Maharshi @D1 ; Majili @D1 ; Evaru @T1 ; Brochevarevarura @C1 ; F2: Fun and Frustration @C1 ; iSmart Shankar @A1 ; Sye Raa Narasimha Reddy @W1 ; Dear Comrade @R1 ; Mallesham @D1 ; Nani's Gang Leader @C1 ; Oh! Baby @F1 ; Gaddalakonda Ganesh @A1 ; Saaho @A1 ; Chitralahari @D1 ; Mathu Vadalara @C1 ; Raja Vaaru Rani Gaaru @R1 ; Venky Mama @C1 ; Vinaya Vidheya Rama @A1 ; Prati Roju Pandage @D1 ; Falaknuma Das @A1",
  2020: 'Sarileru Neekevvaru @A1 ; HIT: The First Case @T1 ; Bheeshma @C1 ; V @T1 ; Colour Photo @R1 ; Middle Class Melodies @C1 ; Palasa 1978 @D1 ; Krishna and His Leela @R1 ; Uma Maheswara Ugra Roopasya @D1 ; Jaanu @R1 ; World Famous Lover @R2 ; Disco Raja @S1 ; Solo Brathuke So Better @C1 ; Bhanumathi & Ramakrishna @R1',
  2021: 'Akhanda @A1 ; Vakeel Saab @D1 ; Shyam Singha Roy @D1 ; Krack @A1 ; Love Story @R1 ; Cinema Bandi @C1 ; Most Eligible Bachelor @R1 ; Zombie Reddy @H1 ; Naandhi @Cr1 ; Raja Raja Chora @C1 ; Drushyam 2 @T1 ; Republic @D1 ; Tuck Jagadish @D1 ; Maestro @T1 ; Ek Mini Katha @C1 ; Red @T1 ; Skylab @C1 ; Check @T2',
  2022: 'Karthikeya 2 @Ad1 ; Major @W1 ; Bimbisara @F1 ; DJ Tillu @C1 ; Sarkaru Vaari Paata @A1 ; Bheemla Nayak @A1 ; Acharya @A1 ; Ante Sundaraniki @C1 ; HIT: The Second Case @T1 ; F3: Fun and Frustration @C1 ; Radhe Shyam @R1 ; Oke Oka Jeevitham @S1 ; Masooda @H1 ; Godfather @A1 ; Dhamaka @A1 ; 18 Pages @R1 ; Yashoda @T1 ; Bangarraju @F1 ; Virata Parvam @R1 ; Liger @A1',
  2023: 'Dasara @A1 ; Baby @R1 ; Balagam @D1 ; Waltair Veerayya @A1 ; Veera Simha Reddy @A1 ; Virupaksha @H1 ; Bhagavanth Kesari @A1 ; Miss Shetty Mr Polishetty @C1 ; Bro @F1 ; Skanda: The Attacker @A1 ; Mad @C1 ; Kushi @R1 ; Samajavaragamana @C1 ; Agent @A1 ; Custody @A1 ; Tiger Nageswara Rao @A1 ; Bhola Shankar @A1 ; Writer Padmabhushan @C1 ; Keedaa Cola @C1 ; Mangalavaaram @T1',
  2024: 'Guntur Kaaram @A1 ; Tillu Square @C1 ; Lucky Baskhar @Cr1 ; Saripodhaa Sanivaaram @A1 ; Ka @M1 ; 35 Chinna Katha Kaadu @D1 ; Committee Kurrollu @D1 ; Mathu Vadalara 2 @C1 ; Naa Saami Ranga @A1 ; Eagle @A1 ; Aay @C1 ; Om Bheem Bush @C1 ; Gaami @Ad1 ; Double iSmart @A1 ; The Family Star @R1 ; Saindhav @A1 ; Zebra @Cr1 ; Ambajipeta Marriage Band @D1',
  2025: 'Game Changer @A1 ; Sankranthiki Vasthunam @C1 ; Thandel @R1 ; HIT: The Third Case @T1 ; They Call Him OG @A1 ; Mirai @F1 ; Court @D1 ; Kuberaa @D1 ; Little Hearts @R1 ; Daaku Maharaaj @A1 ; Single @C1 ; Mad Square @C1 ; Kannappa @D1 ; Hari Hara Veera Mallu @A1 ; The Girlfriend @D1 ; Akhanda 2: Thaandavam @A1 ; Subham @H1 ; Robinhood @A1'
}

const KANNADA = {
  2007: 'Milana @R1 ; Duniya @A1 ; Cheluvina Chittara @R1 ; Aa Dinagalu @Cr1 ; Arasu @R1',
  2012: 'Krantiveera Sangolli Rayanna @W1 ; Anna Bond @A2 ; Edegarike @Cr1 ; Katariveera Surasundarangi @F2 ; Addhuri @R1 ; Drama @C1 ; Romeo @R2',
  2013: 'Googly @R1 ; Bhajarangi @A1 ; Myna @R1 ; Charminar @R1 ; Bachchan @A1 ; Brindavana @A2 ; Topiwala @C2 ; Simple Agi Ondh Love Story @R1',
  2014: 'Ugramm @A1 ; Gajakesari @A1 ; Mr. and Mrs. Ramachari @R1 ; Drishya @T1 ; Maanikya @A1 ; Bahaddur @R1 ; Oggarane @R1 ; Ambareesha @A2 ; Adyaksha @C1',
  2015: '1st Rank Raju @C1 ; Uppi 2 @T1 ; Ranna @A1 ; Vajrakaya @A2 ; Masterpiece @A1 ; Mythri @D1 ; Kendasampige @T1',
  2016: 'U Turn @T1 ; Shivalinga @H1 ; Doddmane Hudga @A1 ; Jaguar @A2 ; Killing Veerappan @Cr1 ; Rama Rama Re... @D1 ; Mungaru Male 2 @R1 ; Kotigobba 2 @A1 ; Santhu Straight Forward @A2',
  2017: 'Raajakumara @D1 ; Ondu Motteya Kathe @C1 ; Mufti @A1 ; Beautiful Manasugalu @D1 ; Hebbuli @A1 ; Operation Alamelamma @C1 ; Bharjari @A1 ; Anjani Putra @A1 ; Chakravarthy @A1 ; Chamak @C1 ; Tarak @R1 ; Urvi @T2',
  2018: 'Tagaru @A1 ; Nathicharami @D1 ; Sarkari Hi. Pra. Shaale, Kasaragodu, Koduge: Ramanna Rai @C1 ; Aa Karaala Ratri @T1 ; Gultoo @T1 ; Humble Politician Nograj @C1 ; Ondalla Eradalla @D1 ; The Villain @A1 ; Ambi Ning Vayassaytho @C1 ; Ayogya @C1 ; Raambo 2 @C1',
  2019: 'Yajamana @A1 ; Kurukshetra @W1 ; Kavaludaari @T1 ; Pailwaan @A1 ; I Love You @R1 ; Gantumoote @R1 ; Mundina Nildana @R1 ; Natasaarvabhowma @H1 ; Bharaate @A1',
  2020: 'Dia @R1 ; Love Mocktail @R1 ; French Biriyani @C1 ; Act 1978 @T1 ; Popcorn Monkey Tiger @Cr1 ; Law @T1 ; Bheemasena Nalamaharaja @C1 ; Shivaji Surathkal @M1',
  2021: 'Roberrt @A1 ; Yuvarathnaa @A1 ; Badava Rascal @C1 ; Ninna Sanihake @R1 ; Bhajarangi 2 @F1 ; Pogaru @A1 ; Salaga @A1 ; Rathnan Prapancha @D1 ; Hero @A1 ; Kotigobba 3 @A1',
  2022: 'James @A1 ; Vikrant Rona @M1 ; Gandhada Gudi @Ad1 ; Gaalipata 2 @R1 ; Vedha @A1 ; Love 360 @R1 ; Guru Shishyaru @D1 ; Old Monk @C1 ; Avatara Purusha @C1 ; Harikathe Alla Girikathe @C1 ; Dollu @D1',
  2023: 'Sapta Saagaradaache Ello – Side A @R1 ; Sapta Saagaradaache Ello – Side B @R1 ; Kaatera @A1 ; Hostel Hudugaru Bekagiddare @C1 ; Daredevil Musthafa @C1 ; Toby @T1 ; Ghost @A1 ; Aachar & Co @D1 ; Kabzaa @A1 ; Kranti @A1 ; Swathi Mutthina Male Haniye @R1',
  2024: 'Bagheera @A1 ; Max @A1 ; Bheema @A1 ; UI @S1 ; Krishnam Pranaya Sakhi @R1 ; Ibbani Tabbida Ileyali @R1 ; Shakhahaari @T1 ; Blink @S1 ; Martin @A1 ; Yuva @A1 ; Bhairathi Ranagal @A1',
  2025: 'Su From So @C1 ; Kantara: Chapter 1 @F1 ; Ekka @A1 ; Junior @R2'
}

/** Later additions go here, so ids already given never move: ['Title', year, 'Language', 'Genre', popularity]. */
const APPENDED = []

// How many people outside its own language know a film, roughly: keeps levels comparable across cinemas.
const REACH = { Hindi: 0, Malayalam: -6, Tamil: -5, Telugu: -5, Kannada: -8 }

function expand(language, byYear) {
  return Object.entries(byYear).flatMap(([year, line]) =>
    line.split(' ; ').map((item) => {
      const [, title, genre, level] = /^(.+) @([A-Z][a-z]?)([123])$/.exec(item)
      return [title, Number(year), language, GENRES[genre], POPULARITY[level] + REACH[language]]
    })
  )
}

const ROWS = [
  ...expand('Hindi', HINDI),
  ...expand('Malayalam', MALAYALAM),
  ...expand('Tamil', TAMIL),
  ...expand('Telugu', TELUGU),
  ...expand('Kannada', KANNADA),
  ...APPENDED
]

export const indianFilms = ROWS.map(([title, year, language, genre, popularity], i) => ({
  id: FIRST_ID + i,
  title,
  year,
  genres: [genre],
  origin_language: language,
  popularity,
  in_deck: false,
  tags: language === 'Malayalam' ? ['indian', 'malayalam'] : ['indian']
}))
