// 🇲🇾 Five casual Malay words a day for the crew login. The list is written here, so it costs nothing.
// The next five only come once today's quiz is done: a day away never skips any. A word she got
// wrong is asked again three days later.
export type Word = { w: string; m: string; ex: string; en: string }
const LIST = `
jom|Let's go|Jom makan!|Let's go eat!
sedap|Delicious|Sedapnya!|So delicious!
lapar|Hungry|Saya lapar.|I'm hungry.
penat|Tired|Penatnya hari ni.|So tired today.
sayang|Love, dear|Sayang awak.|Love you.
boleh|Can, okay|Boleh tak?|Can or not?
tak|No, not|Tak nak.|Don't want.
nak|Want|Nak kopi?|Want coffee?
dah|Already|Dah makan?|Eaten already?
belum|Not yet|Belum tidur lagi?|Still not asleep?
alamak|Oh no!|Alamak, lupa!|Oh no, I forgot!
best|Great, fun|Best gila!|Crazy good!
betul|True, correct|Betul ke?|Is that true?
cepat|Fast, quick|Cepat sikit!|Hurry up a bit!
nanti|Later|Nanti saya call.|I'll call later.
makan|Eat|Jom makan!|Let's go eat!
minum|Drink|Nak minum apa?|What do you want to drink?
pedas|Spicy|Pedasnya!|So spicy!
manis|Sweet|Manisnya senyum awak.|Your smile is so sweet.
tapau|Takeaway food|Tapau satu.|One to take away.
kopi|Coffee|Kopi satu.|One coffee.
teh tarik|Pulled milk tea|Teh tarik satu.|One pulled milk tea.
ais|Ice|Kurang ais.|Less ice.
nasi|Rice|Tambah nasi.|More rice.
telur|Egg|Telur dua.|Two eggs.
tidur|Sleep|Jom tidur.|Let's sleep.
bangun|Wake up|Dah bangun?|Awake already?
mandi|Shower|Saya nak mandi.|I want to shower.
rehat|Rest|Rehat dulu.|Rest first.
mimpi|Dream|Mimpi indah.|Sweet dreams.
saya|I, me|Tunggu saya.|Wait for me.
awak|You|Awak kat mana?|Where are you?
dia|He or she|Dia tidur.|She's sleeping.
kita|We, us|Jom kita balik.|Let's head back.
kawan|Friend|Dia kawan saya.|She's my friend.
apa|What|Buat apa tu?|What are you doing?
mana|Where|Nak pergi mana?|Where do you want to go?
bila|When|Bila balik?|When are you back?
siapa|Who|Siapa tu?|Who's that?
kenapa|Why|Kenapa senyum?|Why are you smiling?
terima kasih|Thank you|Terima kasih, sayang.|Thank you, dear.
sama-sama|You're welcome|Sama-sama!|You're welcome!
maaf|Sorry|Maaf, lambat.|Sorry, I'm late.
tolong|Help, please|Tolong saya.|Help me.
selamat pagi|Good morning|Selamat pagi, sayang.|Good morning, dear.
rumah|House, home|Saya kat rumah.|I'm at home.
balik|Go back, return|Jom balik.|Let's go back.
pergi|Go|Pergi mana?|Going where?
sini|Here|Mari sini.|Come here.
sana|There|Letak kat sana.|Put it there.
berapa|How much|Berapa ni?|How much is this?
mahal|Expensive|Mahalnya!|So expensive!
murah|Cheap|Murah je.|It's really cheap.
beli|Buy|Nak beli apa?|What do you want to buy?
duit|Money|Tak ada duit.|No money.
panas|Hot|Panasnya!|So hot!
sejuk|Cold|Sejuk gila!|Crazy cold!
hujan|Rain|Hujan lagi.|Raining again.
salji|Snow|Cantiknya salji.|The snow is so beautiful.
cuaca|Weather|Cuaca cantik hari ni.|Lovely weather today.
hari ni|Today|Hari ni cuti.|Today is a day off.
esok|Tomorrow|Jumpa esok.|See you tomorrow.
semalam|Yesterday|Semalam saya kerja.|I worked yesterday.
sekarang|Now|Balik sekarang?|Going back now?
sekejap|Just a moment|Sekejap ya.|Just a moment.
kapal terbang|Airplane|Kapal terbang besar.|A big airplane.
lambat|Late, slow|Lambatnya!|So slow!
sampai|Arrive|Dah sampai?|Arrived already?
beg|Bag|Beg saya mana?|Where's my bag?
cuti|Day off, holiday|Bila cuti?|When is your day off?
cantik|Beautiful|Cantiknya awak!|You're so beautiful!
kacak|Handsome|Suami saya kacak.|My husband is handsome.
comel|Cute|Comelnya!|So cute!
baju|Clothes|Baju baru?|New clothes?
kasut|Shoes|Kasut cantik.|Nice shoes.
gembira|Happy|Saya gembira.|I'm happy.
sedih|Sad|Jangan sedih.|Don't be sad.
marah|Angry|Jangan marah.|Don't be angry.
rindu|Miss someone|Rindu awak.|Miss you.
takut|Scared|Jangan takut.|Don't be scared.
anjing|Dog|Anjing saya comel.|My dog is cute.
kucing|Cat|Kucing tu tidur.|That cat is sleeping.
burung|Bird|Tengok burung tu!|Look at that bird!
ikan|Fish|Nak ikan bakar.|I want grilled fish.
ayam|Chicken|Ayam goreng satu.|One fried chicken.
suami|Husband|Dia suami saya.|He's my husband.
isteri|Wife|Saya isteri dia.|I'm his wife.
mak|Mum|Mak masak apa?|What is Mum cooking?
ayah|Dad|Ayah dah balik.|Dad is back.
adik|Younger brother or sister|Adik saya lapar.|My little sister is hungry.
lah|Makes it friendly|Jomlah!|Come on, let's go!
kan|..., isn't it?|Sedap, kan?|Delicious, isn't it?
je|Only, just|Sikit je.|Just a little.
pun|Also, too|Saya pun.|Me too.
dulu|First, before that|Makan dulu.|Eat first.
banyak|A lot|Banyaknya!|So much!
sikit|A little|Nak sikit.|I want a little.
lagi|More, again|Nak lagi?|Want more?
cukup|Enough|Dah cukup.|That's enough.
semua|Everything, all|Nak semua!|I want everything!
pintu|Door|Tutup pintu.|Close the door.
bilik|Room|Bilik nombor berapa?|What room number?
katil|Bed|Katil ni selesa.|This bed is comfy.
bantal|Pillow|Mana bantal saya?|Where's my pillow?
selimut|Blanket|Nak selimut?|Want a blanket?
cakap|Talk, say|Awak cakap apa?|What did you say?
dengar|Listen, hear|Dengar tak?|Can you hear me?
tengok|Look, watch|Jom tengok movie.|Let's watch a movie.
gambar|Picture, photo|Jom ambil gambar!|Let's take a photo!
telefon|Phone|Mana telefon saya?|Where's my phone?
lepak|Hang out, chill|Jom lepak.|Let's hang out.
gila|Crazy|Sedap gila!|Crazy delicious!
malas|Lazy|Malasnya nak bangun.|Too lazy to get up.
kelakar|Funny|Awak ni kelakar.|You're funny.
sibuk|Busy|Sibuk tak?|Busy or not?
peluk|Hug|Nak peluk.|I want a hug.
cium|Kiss|Cium sikit.|Give me a little kiss.
pegang|Hold|Pegang tangan saya.|Hold my hand.
tangan|Hand|Tangan awak sejuk.|Your hand is cold.
senyum|Smile|Senyum sikit!|Smile a little!
buah|Fruit|Nak buah?|Want some fruit?
pisang|Banana|Pisang goreng sedap.|Fried banana is delicious.
mangga|Mango|Mangga ni manis.|This mango is sweet.
kuih|Small Malay cakes|Kuih ni sedap.|This little cake is delicious.
roti|Bread|Nak roti bakar.|I want toast.
sakit|Sore, sick|Sakit ke?|Does it hurt?
kepala|Head|Sakit kepala.|I have a headache.
perut|Tummy|Sakit perut.|I have a tummy ache.
kaki|Foot, leg|Kaki saya penat.|My feet are tired.
ubat|Medicine|Dah makan ubat?|Taken your medicine?
besar|Big|Besarnya!|So big!
kecil|Small|Rumah kecil.|A small house.
baru|New|Kasut baru!|New shoes!
lama|A long time|Lama tak jumpa!|Long time no see!
bersih|Clean|Bilik ni bersih.|This room is clean.
buat|Do, make|Jom buat kek.|Let's make a cake.
cari|Look for|Cari apa?|What are you looking for?
tunggu|Wait|Tunggu sekejap.|Wait a moment.
jalan|Walk, road|Jom jalan-jalan.|Let's go for a stroll.
main|Play|Jom main!|Let's play!
jangan|Don't|Jangan lupa.|Don't forget.
risau|Worry|Jangan risau.|Don't worry.
cuba|Try|Cuba sikit.|Try a little.
hebat|Awesome|Hebatlah awak!|You're awesome!
hati-hati|Be careful|Hati-hati, sayang.|Be careful, dear.
selamat malam|Good night|Selamat malam, sayang.|Good night, dear.
jumpa|Meet, see someone|Jumpa nanti.|See you later.
bintang|Star|Banyaknya bintang!|So many stars!
hadiah|Present, gift|Hadiah untuk awak.|A present for you.
selamanya|Forever|Sayang awak selamanya.|Love you forever.`
export const WORDS: Word[] = LIST.trim().split('\n').map(l => { const [w, m, ex, en] = l.split('|'); return { w, m, ex, en } })
export const PER_DAY = 5, QUIZ_COINS = 50
const SETS = WORDS.length / PER_DAY

export type Malay = { set: number; day: string; again?: { i: number; on: string }[] } // set = how many quizzes are done
export const quizDone = (x: Malay | undefined, day: string) => x?.day === day
export function wordsToday(x: Malay | undefined, day: string): number[] {
  const s = ((x?.set ?? 0) - (quizDone(x, day) ? 1 : 0)) % SETS
  return Array.from({ length: PER_DAY }, (_, k) => s * PER_DAY + k)
}
// Words she missed before, two at most a day.
export const wordsAgain = (x: Malay | undefined, day: string): number[] => (quizDone(x, day) ? [] : (x?.again ?? []).filter(a => a.on <= day && !wordsToday(x, day).includes(a.i)).slice(0, 2).map(a => a.i))
export function finishQuiz(x: Malay | undefined, miss: unknown, day: string): Malay | null {
  if (quizDone(x, day)) return null
  const asked = [...wordsToday(x, day), ...wordsAgain(x, day)], bad = Array.isArray(miss) ? asked.filter(i => miss.includes(i)) : []
  const on = new Date(Date.parse(day) + 3 * 86_400_000).toISOString().slice(0, 10)
  return { set: (x?.set ?? 0) + 1, day, again: [...(x?.again ?? []).filter(a => !asked.includes(a.i)), ...bad.map(i => ({ i, on }))] }
}
