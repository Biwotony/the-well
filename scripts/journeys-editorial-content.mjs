// Deterministic editorial completion for the Our Honest Days journeys catalogue.
//
// The catalogue migration (20261219180000) seeded 22 journeys and 185 days
// from one shared template, so published days repeated the same prayer,
// practice and invitation on every day. This module holds curated,
// per-journey and per-day editorial material for the 16 standard journeys
// (135 days) and composes each field deterministically from that material.
// The six safety-sensitive journeys are deliberately not rewritten here:
// they stay in review for human judgement, and the publication readiness
// gate in the generated migration keeps unfinished or repetitive journeys
// from being published.
//
// Regenerate the migration with:
//   node scripts/generate-journeys-editorial.mjs
// Verify content and migration are in sync with:
//   node scripts/generate-journeys-editorial.mjs --check

import { createHash } from "node:crypto";

export const EDITORIAL_VERSION = "2026-12-20.1";

export const SENSITIVE_JOURNEY_SLUGS = [
  "when-i-no-longer-feel-desired",
  "learning-to-speak-without-fear",
  "after-the-affair",
  "forgiving-without-losing-yourself",
  "can-i-ever-trust-him-again",
  "when-staying-is-hurting-you",
];

// Phrases from the original seed template. None of these may survive in a
// published day, and the readiness gate rejects them at publish time.
export const TEMPLATE_PHRASES = [
  "Begin with an ordinary moment from your own week",
  "feels closest to home",
  "You do not need to solve the whole season today",
  "honest attention is already a faithful place to start",
  "in its wider passage and in your preferred translation",
  "rather than using it as a slogan",
  "separate what you know from what fear or hope is filling in",
  "Gentleness does not require pretending",
  "What have you been carrying quietly that deserves honest words or support",
  "What would a small, safe next step look like in your actual circumstances",
  "Choose one achievable action for today, such as writing three honest sentences",
  "God, meet me in the life I am actually living",
  "clarity without shame, courage without haste",
  "Tomorrow, return for the next part of the journey",
  "without needing to have finished processing it",
  "Read the linked story. Opening:",
];

// Short, accurate context notes for every scripture reference used below.
// The notes paraphrase rather than quote, so no translation text is copied.
export const SCRIPTURE_CONTEXT = {
  "Genesis 2:18": "In the creation account, before anything has gone wrong, God names aloneness as the one thing that is not good, and the answer begins with companionship rather than self improvement.",
  "Genesis 2:24": "This verse describes marriage as leaving and cleaving, a reordering of loyalties that honours parents without letting the older household govern the new one.",
  "Exodus 20:8-10": "The Sabbath command gives rest to the whole household, including servants and animals, which means rest in Scripture is a gift built into the week rather than a reward for finishing everything.",
  "Exodus 35:30-35": "Bezalel is filled with skill for craftsmanship and teaching, a reminder that practical abilities are named in Scripture as part of how God equips people for meaningful work.",
  "Deuteronomy 6:6-7": "Moses tells parents to carry these words into ordinary rhythms, sitting at home, walking along the road, lying down and getting up, so faith is woven into daily life rather than confined to special occasions.",
  "Joshua 1:9": "God speaks courage to Joshua at the edge of an unfamiliar future, grounding the command in presence rather than in Joshua feeling ready.",
  "Joshua 24:15": "Near the end of his life Joshua invites the people to choose whom they will serve, and he speaks for his own household with a clarity that was formed over many years.",
  "Ruth 1:16-17": "Ruth binds herself to Naomi with words of loyalty spoken in grief, choosing companionship and faith when returning home would have been easier.",
  "Ruth 2:10-12": "Boaz notices Ruth, speaks kindly to her and blesses the loyalty she has shown Naomi, so kindness here is attentive and specific rather than sentimental.",
  "1 Samuel 1:9-18": "Hannah prays out of deep anguish and is misunderstood by Eli, yet she keeps speaking honestly to God and leaves with a changed face before her circumstances change.",
  "1 Samuel 16:7": "When Samuel is impressed by appearance, God reminds him that people look at the outward form while God looks at the heart.",
  "Psalm 4:8": "David ends a psalm written under pressure by lying down in peace, trusting that safety through the night rests with God rather than with his own vigilance.",
  "Psalm 13:1-6": "This psalm begins with repeated questions about how long God will seem absent, and it moves toward trust without pretending the waiting has been easy.",
  "Psalm 16:5-6": "David speaks of God as his portion and describes the boundary lines of his life as pleasant, which is gratitude for a particular life rather than envy of another one.",
  "Psalm 27:13-14": "The psalmist expects to see God's goodness in the land of the living and then counsels his own heart to wait with courage.",
  "Psalm 34:5": "Those who look to God are described as radiant and unashamed, a picture of dignity restored in God's presence.",
  "Psalm 34:18": "This verse says God is close to the brokenhearted and saves those who are crushed in spirit, placing nearness rather than explanation at the centre.",
  "Psalm 37:4": "Delighting in God is linked here with the desires of the heart, inviting readers to bring their longings into God's presence rather than burying them.",
  "Psalm 42:1-5": "The writer thirsts for God while remembering happier worship, and he speaks to his own downcast soul with honesty and hope in the same breath.",
  "Psalm 42:3-5": "Tears have been the writer's food while others ask where his God is, and he answers his own soul by remembering and hoping.",
  "Psalm 42:11": "The refrain of this psalm asks why the soul is downcast and then chooses hope, without denying that the trouble is real.",
  "Psalm 68:6": "God is praised as the one who sets the lonely in families, which widens the picture of belonging beyond one household shape.",
  "Psalm 73:2-3": "Asaph confesses that his feet nearly slipped when he envied people who seemed untroubled, naming comparison as a spiritual danger.",
  "Psalm 77:11-12": "In a sleepless night the writer chooses to remember God's deeds and meditate on them, letting memory steady a heart that feels forgotten.",
  "Psalm 90:12": "Moses asks God to teach us to number our days so that we gain a heart of wisdom, treating time as something to receive attentively.",
  "Psalm 90:17": "The prayer asks for God's favour to rest on his people and for the work of their hands to be established, blessing ordinary labour.",
  "Psalm 92:12-15": "The righteous are pictured like trees planted in God's house, still bearing fruit in old age and declaring that God is upright.",
  "Psalm 103:8-14": "God is described as compassionate and gracious, slow to anger, and mindful that we are dust, so mercy here knows exactly how frail people are.",
  "Psalm 126:5-6": "Those who sow in tears are promised a harvest of joy, with the sower going out weeping and returning carrying sheaves.",
  "Psalm 127:3-5": "Children are called a heritage and a reward, spoken of as gift rather than achievement, which changes how their lives are held.",
  "Psalm 133:1": "This short psalm celebrates how good and pleasant it is when God's people live together in unity, picturing blessing flowing like oil and dew.",
  "Psalm 139:13-16": "The writer marvels that God formed his inward parts and knew his days before any of them existed, so being fully known comes before being useful.",
  "Psalm 139:23-24": "The psalm ends by inviting God to search the heart and lead in the way everlasting, a brave prayer for someone who wants honesty over self deception.",
  "Proverbs 3:5-6": "Trusting God with all the heart and refusing to lean only on our own understanding is paired with the promise of directed paths.",
  "Proverbs 4:23": "Guarding the heart is urged above all else because everything a person does flows from it, which makes inner boundaries a matter of wisdom.",
  "Proverbs 15:1": "A gentle answer is said to turn away wrath while a harsh word stirs up anger, so tone carries real power in a home.",
  "Proverbs 17:22": "A cheerful heart is called good medicine, which honours laughter as part of health rather than a distraction from serious faith.",
  "Proverbs 18:13": "Answering before listening is called folly and shame, a sharp little proverb about the cost of rushing to reply.",
  "Proverbs 19:20": "Listening to advice and accepting instruction is linked with wisdom in later days, while still leaving the listener responsible for discernment.",
  "Proverbs 24:3-4": "A house is built by wisdom and filled with precious things through knowledge, picturing a home shaped slowly and deliberately.",
  "Proverbs 27:10": "A neighbour nearby is valued over a brother far away in a day of trouble, honouring the support that is actually within reach.",
  "Proverbs 29:11": "Fools give full vent to their anger while the wise quietly hold it back, which is about timing and self control rather than silence forever.",
  "Proverbs 31:25": "The woman of strength is clothed with dignity and can laugh at the days to come, a portrait of confidence rooted in character.",
  "Ecclesiastes 2:24": "The teacher commends eating, drinking and finding satisfaction in work as gifts from God's hand, receiving ordinary pleasure without apology.",
  "Ecclesiastes 3:1-8": "There is a season for everything under heaven, including weeping and laughing, mourning and dancing, so grief is given a legitimate place in time.",
  "Ecclesiastes 3:11": "God is said to make everything beautiful in its time and to set eternity in the human heart, even though we cannot see the whole work from beginning to end.",
  "Ecclesiastes 4:9-12": "Two are better than one because they can lift each other up, keep each other warm and stand together, and a cord of three strands is not quickly broken.",
  "Song of Songs 2:10-13": "The beloved is invited to rise and come away as winter passes and blossoms appear, a picture of tenderness that notices the season changing.",
  "Song of Songs 8:6-7": "Love is described as strong as death and unquenchable by many waters, and it cannot be bought, which gives desire both dignity and weight.",
  "Isaiah 40:28-31": "The everlasting God does not grow weary, and those who wait on him renew their strength, rising like eagles and walking without fainting.",
  "Isaiah 41:10": "God tells his fearful people not to be afraid because he is with them, promising strength, help and an upholding hand.",
  "Isaiah 43:1-3": "God calls his people by name and promises presence through waters and fire, so belonging is spoken before rescue is described.",
  "Isaiah 43:18-19": "God tells his people not to dwell on former things because he is doing a new thing, making a way in the wilderness and streams in the wasteland.",
  "Isaiah 43:19": "The promise of a new thing springing up, with a way in the wilderness and rivers in the desert, is spoken to people who know exile and loss.",
  "Jeremiah 29:11": "These well loved words were spoken to exiles facing a long wait, so the hope they carry is patient rather than instant.",
  "Lamentations 3:22-24": "In the middle of devastation the writer remembers that God's mercies never end and are new every morning, and he calls God his portion.",
  "Lamentations 3:22-23": "Great is God's faithfulness is confessed from inside ruin, with mercies renewed each morning rather than explained from a distance.",
  "Habakkuk 1:2-4": "The prophet cries out about violence and injustice and asks how long, showing that complaint brought to God is part of biblical prayer.",
  "Habakkuk 3:17-19": "Even if the fig tree does not bud and the fields produce no food, Habakkuk chooses to rejoice in God, who makes his feet like the deer's.",
  "Zechariah 4:10": "The day of small things is not to be despised, because God rejoices to see the work begin even when it looks modest.",
  "Zephaniah 3:17": "God is pictured rejoicing over his people with singing, delighting in them and quieting them with his love.",
  "Matthew 5:23-24": "Jesus tells worshippers to leave the gift at the altar and first be reconciled, placing repair with people ahead of religious performance.",
  "Matthew 6:25-34": "Jesus teaches his followers not to be consumed by worry about food and clothing, pointing to the Father who knows what they need.",
  "Matthew 7:7-11": "Asking, seeking and knocking are encouraged with the picture of a Father who gives good gifts rather than stones and snakes.",
  "Matthew 11:28-30": "Jesus invites the weary and burdened to come to him for rest, describing his yoke as easy and his burden as light.",
  "Mark 6:31": "Jesus tells his tired disciples to come away and rest for a while, because so many people were coming and going that they had no leisure even to eat.",
  "Luke 10:38-42": "Martha is distracted by many preparations while Mary sits and listens, and Jesus gently protects the place of simply being with him.",
  "Luke 15:11-32": "The father in this parable runs to meet his returning son and also goes out to plead with the elder brother, so grace moves toward both kinds of lostness.",
  "John 8:1-11": "Jesus refuses to join the condemnation of a woman dragged before him, dispersing her accusers and sending her away without shame.",
  "John 11:25-26": "Jesus tells Martha that he is the resurrection and the life, speaking hope to a grieving sister before her brother is raised.",
  "John 11:32-36": "Mary falls at Jesus' feet weeping, and Jesus is deeply moved and weeps with her, so grief is met with tears before it is met with answers.",
  "John 15:11": "Jesus speaks of his joy being in his followers so that their joy may be complete, tying joy to abiding in his love.",
  "John 15:12-15": "Jesus calls his followers friends rather than servants, because he has made known to them what he heard from the Father.",
  "Acts 2:46-47": "The early believers broke bread in homes with glad and sincere hearts, and their shared table became part of their witness.",
  "Romans 8:24-25": "Hope that is seen is not hope at all, so believers wait patiently for what they do not yet have, and waiting itself becomes an act of faith.",
  "Romans 12:10": "Believers are urged to be devoted to one another in love and to honour one another above themselves, which begins with the people nearest us.",
  "Romans 12:15": "Rejoicing with those who rejoice and mourning with those who mourn is given as a simple, demanding shape of shared life.",
  "Romans 12:18": "As far as it depends on you, live at peace with everyone, a call that is wholehearted about our part and honest about its limits.",
  "Romans 15:13": "Paul prays that the God of hope would fill believers with joy and peace so that they overflow with hope by the Spirit's power.",
  "1 Corinthians 6:19-20": "The body is called a temple of the Holy Spirit, bought at a price, so caring for the body is treated as honouring God.",
  "1 Corinthians 12:4-7": "There are different kinds of gifts but the same Spirit, and each manifestation is given for the common good, so no gift is too small to matter.",
  "1 Corinthians 13:4-7": "Love is described as patient and kind, not self seeking and not easily angered, keeping no record of wrongs and always hoping.",
  "1 Corinthians 13:13": "Faith, hope and love remain, and the greatest of these is love, which outlasts every season that changes around it.",
  "2 Corinthians 12:9": "God tells Paul that his grace is sufficient and his power is made perfect in weakness, so weakness is not disqualification.",
  "Galatians 5:1": "It is for freedom that Christ has set us free, and believers are urged to stand firm rather than return to a yoke of slavery.",
  "Galatians 6:2": "Carrying each other's burdens is named as fulfilling the law of Christ, which makes receiving help part of faithfulness rather than a failure of it.",
  "Galatians 6:4-5": "Each person should test their own work rather than compare it with someone else, and each will carry their own load.",
  "Galatians 6:9": "Believers are urged not to become weary in doing good, because at the proper time they will reap a harvest if they do not give up.",
  "Ephesians 4:2-3": "Humility, gentleness and patience, bearing with one another in love, are how unity is kept through the bond of peace.",
  "Ephesians 4:26-27": "Anger itself is acknowledged while sinning in anger and letting the sun go down on it are warned against, because unresolved anger gives the devil a foothold.",
  "Ephesians 4:29": "Speech is to build others up according to their needs, so words are measured by whether they give grace to those who hear.",
  "Philippians 1:3-6": "Paul thanks God for partners in the gospel and trusts that the one who began a good work will carry it on to completion.",
  "Philippians 1:6": "The God who began a good work is trusted to complete it, which means an unfinished life is not an abandoned one.",
  "Philippians 3:13-14": "Paul forgets what is behind and strains toward what is ahead, pressing on toward the goal, without pretending the past did not happen.",
  "Philippians 4:6-7": "Anxiety is answered with prayer and thanksgiving, and God's peace is promised to guard hearts and minds in Christ Jesus.",
  "Philippians 4:11-13": "Paul has learned to be content in plenty and in need, finding strength through Christ rather than through circumstances improving first.",
  "Colossians 3:12-14": "God's chosen people are told to clothe themselves with compassion, kindness, humility, gentleness and patience, and over all these to put on love.",
  "Colossians 3:13": "Bearing with each other and forgiving one another is grounded in the forgiveness believers have received from the Lord.",
  "Colossians 3:21": "Parents are warned not to embitter their children or they will become discouraged, so authority at home is measured by its effect on tender hearts.",
  "Colossians 4:6": "Conversation is to be always full of grace and seasoned with salt, so that believers know how to answer everyone.",
  "1 Thessalonians 5:16-18": "Rejoicing always, praying continually and giving thanks in all circumstances are held together as God's will, without denying that circumstances can be hard.",
  "Hebrews 12:15": "Believers are warned to watch that no bitter root grows up to cause trouble, because bitterness spreads quietly and defiles many.",
  "James 1:19-20": "Everyone should be quick to listen, slow to speak and slow to become angry, because human anger does not produce the righteousness God desires.",
  "Micah 6:8": "God sums up what he requires as acting justly, loving mercy and walking humbly with him, a vision of faith that is practical, kind and unpretentious.",
  "James 1:19": "Being quick to listen and slow to speak is given as a mark of wisdom, especially where words have been doing damage.",
};

// Curated editorial material for the 16 standard journeys. Each day is:
// [title, focus, scene, insight, practice, prayerAsk, question, depth?]
// focus is a noun or gerund phrase the composer can weave into sentences,
// scene opens the day in an ordinary moment, insight carries the honest
// conversation, practice is one small doable action, prayerAsk completes
// "Lord, ..." and question is the day's own reflection question. Flagship
// journeys carry an extra depth sentence for the conversation.
export const JOURNEYS = [
  {
    slug: "when-you-feel-married-but-lonely",
    title: "When You Feel Married but Lonely",
    flagship: true,
    phrase: "a marriage where loneliness has settled quietly",
    refs: ["Genesis 2:18", "Psalm 42:1-5", "Ecclesiastes 4:9-12", "Zephaniah 3:17", "Matthew 7:7-11", "Colossians 3:12-14", "Ephesians 4:2-3"],
    days: [
      ["The Quiet at the Table", "the quiet that settles at the table",
        "You can share a house, a bed and a shopping list with someone and still feel strangely alone when the plates are cleared and the evening goes quiet.",
        "Loneliness inside marriage often grows in small silences rather than in one dramatic moment, and naming it plainly is not an accusation but a way of telling the truth about what your heart has been carrying.",
        "Write one honest sentence about where the loneliness feels sharpest this week, and keep it somewhere private where you can return to it without editing yourself.",
        "teach me to name this loneliness without turning it into a verdict on my whole marriage",
        "When did you first notice that being together and feeling close had become two different things?",
        "God called aloneness not good before there was any failure to blame, so your longing for companionship echoes the way you were made rather than exposing a defect in you."],
      ["Grieving the Closeness You Imagined", "grief for the closeness you imagined",
        "Sometimes the ache is sharpest when you remember the couple you expected to be, the easy laughter and the sense that you would always find your way back to each other.",
        "Grief for an imagined marriage can sit alongside real love for the person beside you, and allowing both to be true keeps sorrow from hardening into contempt.",
        "Name one hope you are grieving and one good thing that is still present, and let yourself hold the two side by side for a few unhurried minutes.",
        "comfort me in the gap between the marriage I imagined and the one I am living",
        "Which imagined picture of marriage are you still measuring your real life against, and what does that measuring cost you?",
        "The psalmist remembers worship with joy while his soul is downcast, which means remembering better days and aching in the present can belong in the same prayer."],
      ["The Pattern Beneath the Distance", "the pattern beneath the distance",
        "Distance usually has a rhythm, perhaps the phone that comes out after dinner, the tiredness that ends every conversation, or the subject you both quietly walk around.",
        "Seeing the pattern is kinder than collecting evidence against each other, because a pattern can be interrupted gently while a verdict usually only makes two people defend themselves.",
        "Notice one repeated moment this week where connection usually slips away, and simply observe it with curiosity before you try to change anything.",
        "show me the pattern beneath our distance without letting me use it as a weapon",
        "What usually happens in the minutes before you and your husband drift into separate worlds?",
        "Ecclesiastes pictures companions lifting each other when one falls, so the question is less about who fell first and more about whether you can learn to reach again."],
      ["Speaking to Yourself with Kindness", "the voice you use on yourself",
        "Lonely seasons often come with a harsh inner commentary, telling you that you are too needy, too sensitive, or somehow the reason the warmth has gone.",
        "The voice you use on yourself shapes what you dare to ask for, and a kinder inner voice is not indulgence but the steady ground from which honest words become possible.",
        "When a critical thought about yourself arrives today, answer it with one sentence you would offer a dear friend in the same situation.",
        "quiet the harsh voice in me and let me hear how you delight in your children",
        "What do you say to yourself in lonely moments that you would never say to a friend you love?",
        "Zephaniah pictures God rejoicing over his people with singing, which means the truest voice over your life is delight rather than disappointment."],
      ["Naming What You Actually Need", "the need beneath the ache",
        "Underneath the ache there is usually something specific, perhaps ten minutes of real conversation, a hand reached for without being asked, or simply being asked how you are and waited for.",
        "Needs that stay vague tend to come out as criticism, while a need named clearly and kindly gives your husband something he can actually respond to.",
        "Choose one small, specific need and write it as a gentle request you could say out loud, such as asking for a walk together after dinner this week.",
        "help me ask for what I need with clarity and without shame",
        "If you could ask for one small, concrete kindness this week, what would it be?",
        "Jesus encourages asking, seeking and knocking, and he grounds that encouragement in a Father who gives good gifts, so asking is presented as faith rather than weakness."],
      ["A Small Door Back Toward Each Other", "one small door back toward each other",
        "Reconnection rarely begins with a grand conversation, and more often it starts with tea made without being asked, a question about his day, or sitting in the same room on purpose.",
        "Small doors matter because they are passable on tired days, and a marriage that has grown distant usually needs many small openings rather than one exhausting summit meeting.",
        "Offer one small, warm gesture today that asks for nothing back, and let it be complete in itself whatever the response.",
        "give me grace for small kindnesses that do not keep score",
        "What is one small door toward each other that would feel possible even in a tired week?",
        "Compassion, kindness and patience are described as clothing to put on daily, which suggests warmth is often a chosen practice before it becomes a felt reality."],
      ["Repair in Ordinary Moments", "repair that begins in ordinary moments",
        "By the end of a week like this, nothing may look dramatically different, and yet something in you may be standing in a truer place than where you began.",
        "Repair grows through ordinary faithfulness, through apologies that are specific, listening that slows down, and tenderness repeated until it becomes believable again, and where repair is refused or unsafe, support from trusted people matters just as much.",
        "Choose one ordinary moment this coming week to protect for connection, even if it is only fifteen unhurried minutes with phones in another room.",
        "bless the ordinary moments where repair can begin between us",
        "What would repair look like in your actual week, in minutes and moments rather than in wishes?",
        "Humility, gentleness and patience are how unity is kept, and they are practised in kitchens and car journeys long before they are visible anywhere else."],
    ],
  },
  {
    slug: "finding-our-way-back-to-each-other",
    title: "Finding Our Way Back to Each Other",
    phrase: "a marriage where responsibilities have crowded out companionship",
    refs: ["Ecclesiastes 4:9-12", "Psalm 90:12", "Song of Songs 2:10-13", "Proverbs 18:13", "1 Corinthians 13:4-7", "Mark 6:31", "Ephesians 4:29", "Colossians 3:13", "Proverbs 17:22", "Romans 12:10", "Jeremiah 29:11", "Galatians 6:9", "Deuteronomy 6:6-7", "Philippians 1:3-6"],
    days: [
      ["Remembering You Were Friends", "the friendship underneath the responsibilities",
        "Before the bills, the children and the diary took over, there was probably a season when you simply enjoyed each other and time together needed no justification.",
        "Friendship is not a decorative extra in marriage but part of its foundation, and remembering that you once chose each other's company can soften the way you see the person across the room.",
        "Recall one ordinary moment when you genuinely enjoyed each other, and let yourself remember the details rather than only the fact that it happened.",
        "remind us of the friendship you gave us at the beginning",
        "What did you enjoy about each other before life became mostly logistics?"],
      ["The Years That Filled the Room", "the years that quietly filled the room",
        "Responsibilities rarely announce that they are taking over, and they arrive as school runs, deadlines, caring for parents and the thousand small duties of a shared life.",
        "Naming how the room filled up helps you grieve the drift without turning your spouse into the villain of the story, since often both of you have been carried by the same current.",
        "Sketch a simple timeline of your busiest seasons and notice together, or alone, where companionship started receiving only the leftovers.",
        "teach us to number our days so our years are not only spent but shared",
        "Which season of responsibility most changed the way you spend time together?"],
      ["Noticing What Still Draws You", "what still draws you toward each other",
        "Even in a distant season there are usually small things that still draw you, a shared joke, his steadiness in a crisis, or the way he makes tea exactly as you like it.",
        "Attention is a form of tenderness, and noticing what still draws you is not pretending everything is fine but refusing to let distance tell the whole story.",
        "Write down three small things you still appreciate about your husband, choosing specifics over generalities.",
        "open my eyes to what is still good and still drawing us together",
        "What small, specific things about your husband still warm you, even now?"],
      ["Curiosity After a Long Silence", "curiosity after a long silence",
        "After years together it is easy to assume you already know what he thinks, and conversations shrink to arrangements because curiosity feels unnecessary.",
        "Curiosity is how companionship stays alive, because people keep changing inside familiar faces and being asked a real question can feel like being seen again.",
        "Ask one genuine question today that you do not know the answer to, and listen to the whole reply before adding your own.",
        "make me curious about the man I think I already know completely",
        "What might your husband be carrying, hoping or fearing that you have not asked about in a long time?"],
      ["Affection Without an Agenda", "affection that asks for nothing back",
        "Affection can quietly become transactional, offered when things are going well and withheld when they are not, until both of you stop reaching altogether.",
        "A hand on a shoulder, a kind word at the door, or sitting close on the sofa can be complete gifts in themselves, and gifts rebuild warmth in a way that negotiations rarely do.",
        "Offer one small affectionate gesture today with no agenda attached, and let it land however it lands.",
        "teach my hands and my words to be affectionate without keeping accounts",
        "When did affection between you start feeling like it had to be earned?"],
      ["Making Time That Is Actually Yours", "time that belongs to the two of you",
        "Time together that only happens when everything else is finished usually never happens, because everything else is never finished.",
        "Protecting a modest, regular pocket of time is less romantic than a grand gesture and far more powerful, since companionship grows through repeated, unhurried presence.",
        "Put one small block of time in the diary this week that belongs to the two of you, even if it is a walk around the block after dinner.",
        "help us guard a little time that is ours before the week fills up",
        "What would a realistic, repeatable pocket of time together look like in your current season?"],
      ["Talking Beyond the Logistics", "conversation beyond the logistics",
        "Many couples talk all day and still feel unknown, because the talk is about rotas, shopping and who is collecting whom from where.",
        "Conversation that rebuilds companionship shares inner life, the small fears, the funny moments and the hopes that have nothing to do with running a household.",
        "Share one thing from your inner life today, a hope, a worry or a small delight, and invite his in return without rushing to fix anything.",
        "give us words that build each other up and make room for honesty",
        "When did you last tell each other something that was not about arrangements?"],
      ["Forgiving the Small Neglects", "the small neglects that added up",
        "Distance is often built from small neglects, the unanswered message, the forgotten anniversary detail, the evening spent scrolling while the other waited.",
        "Forgiving small neglects does not mean calling them nothing, and it means releasing the slow accumulation of resentment so that repair has somewhere to stand.",
        "Name one small neglect you have been carrying, decide whether it needs a conversation or a quiet release, and take the first step toward whichever it is.",
        "help me forgive the small neglects before they become a wall between us",
        "Which small neglects have added up in your heart, and what would releasing one of them look like?"],
      ["Laughing Without Forcing It", "laughter that does not have to be forced",
        "Laughter can feel like a test a struggling marriage is failing, and yet shared humour often returns through the side door of ordinary silliness.",
        "You cannot schedule joy into existence, but you can make room for lightness by remembering old jokes, watching something funny together, or letting a small absurd moment be enjoyed rather than corrected.",
        "Share something that made you smile recently, however small, and enjoy it together for a moment without turning it into a lesson.",
        "restore lightness between us and let laughter find its way back",
        "What used to make the two of you laugh until you could hardly breathe?"],
      ["Touch, Tenderness and Trust", "tenderness that rebuilds trust slowly",
        "When companionship has thinned, touch can feel complicated, carrying hope, hurt and uncertainty all at once.",
        "Tenderness rebuilds trust at the speed of safety, through small, welcome gestures that respect each other's pace and never use closeness as a bargaining tool.",
        "Choose one tender, welcome gesture today, such as holding hands on a short walk, and pay attention to what it stirs in you.",
        "teach us tenderness that honours each other and rebuilds trust gently",
        "What forms of tenderness feel safe and welcome to you in this season?"],
      ["Dreaming in the Same Direction", "dreaming in the same direction again",
        "Couples can share a house for years while quietly dreaming in different directions, until the future itself feels like separate property.",
        "Talking about hopes, however modest, gives companionship a forward direction, and even a small shared dream can make the present feel like a journey rather than a waiting room.",
        "Share one hope for the next year, large or small, and ask about his without immediately weighing it against practicalities.",
        "give us hope for our future that we can carry together",
        "What is one hope for your shared future that you have not said out loud recently?"],
      ["When Old Habits Pull You Back", "the old habits that pull you back",
        "A few warmer days can be followed by the old pattern returning, the phones, the tiredness, the short answers, and it is easy to conclude that nothing has changed.",
        "Old habits pulling you back is information rather than failure, and noticing the pull early lets you choose a small correction instead of abandoning the whole effort.",
        "Name the habit most likely to pull you apart this week and agree, or decide, on one small interruption to it.",
        "keep us from growing weary of doing good to each other",
        "Which old habit most reliably pulls you back into distance, and what interrupts it?"],
      ["A Rhythm You Can Keep", "a rhythm of closeness you can keep",
        "Grand resolutions about date nights often collapse under real life, while a modest rhythm, a Saturday coffee or a nightly ten minutes, quietly survives.",
        "A rhythm you can keep beats an ideal you keep failing, because companionship is built by what repeats rather than by what impresses.",
        "Choose one small rhythm to repeat weekly and put the first instance in the diary today.",
        "help us build a rhythm of closeness that fits the life we actually have",
        "What small rhythm of togetherness could survive your busiest week?"],
      ["Beginning Again as Companions", "companionship that begins again gently",
        "Fourteen days will not rewrite years, and they were never meant to, but they can mark the point where you stopped drifting and started choosing each other again in small ways.",
        "Beginning again as companions is mostly a matter of continuing, of curiosity, affection and protected time repeated until the marriage feels like a shared life once more.",
        "Look back over these days, choose the two practices that helped most, and decide how they will continue into next month.",
        "complete the good work you have begun in our companionship",
        "What have you learned about each other in these two weeks that you want to keep practising?"],
    ],
  },
  {
    slug: "when-every-conversation-becomes-a-fight",
    title: "When Every Conversation Becomes a Fight",
    phrase: "a home where ordinary conversation keeps turning sharp",
    refs: ["Proverbs 15:1", "James 1:19-20", "Proverbs 29:11", "Ephesians 4:26-27", "Colossians 4:6", "Matthew 5:23-24", "Romans 12:18"],
    days: [
      ["When Every Talk Turns Sharp", "the sharpness that enters ordinary talk",
        "It can start with something as small as a comment about the shopping and end with both of you in separate rooms, wondering how it escalated so quickly.",
        "When every conversation becomes a fight, the issue is often the pattern rather than the topic, and if talk in your home involves fear, intimidation or control, reaching for trusted support outside the marriage is a wise and faithful step.",
        "Notice today how a conversation changes temperature, and write down the moment it turns, without yet trying to win or fix it.",
        "give me a gentle answer where a harsh word would stir up anger",
        "What are the earliest signs that a conversation between you is about to turn into a fight?"],
      ["The Trigger Beneath the Argument", "the trigger beneath the argument",
        "The argument may be about money or in-laws, but underneath there is often a trigger, feeling dismissed, feeling controlled, or feeling like you never come first.",
        "Triggers are tender places with a history, and understanding yours helps you respond to the present moment instead of to every similar moment that came before it.",
        "Think of your last argument and write down what you felt underneath the anger, choosing the most honest word you can find.",
        "show me the tender place beneath my reactions and meet me there",
        "What feeling usually sits underneath your anger when conversations go wrong?"],
      ["Pausing Before the Words Land", "the pause before words land",
        "Words spoken in the first hot seconds of an argument are the ones most likely to be replayed at midnight, by both of you.",
        "A pause is not surrender and it is not stonewalling when it is named kindly, and saying that you need twenty minutes and will come back can protect a conversation from words neither of you means.",
        "Practise one pause sentence today, such as asking for a short break and naming when you will return to the conversation.",
        "teach me to hold back my words until they can do good rather than harm",
        "What helps you pause before speaking, and what makes pausing feel impossible?"],
      ["Hearing the Fear Under the Anger", "the fear underneath the anger",
        "Anger is loud and fear is quiet, so in most arguments the fear underneath, of losing respect, of being trapped, of not mattering, goes unheard.",
        "Listening for fear changes the shape of a disagreement, because it is harder to fight someone whose fear you have actually heard, and easier to address what the argument is really about.",
        "In your next difficult conversation, ask one question about what your husband is worried about, and listen to the answer in full.",
        "help me hear the fear underneath anger, in him and in myself",
        "What might your husband fear in the arguments you keep having, and what do you fear?"],
      ["Saying the Hard Thing Softly", "saying the hard thing softly",
        "Some things genuinely need saying, about money, about workload, about how you are treated, and softness is about how they are said rather than whether.",
        "A hard truth spoken softly and specifically, about behaviour and its effect on you, is far more likely to be heard than the same truth delivered as a verdict on character.",
        "Take one hard thing you need to say and write it in a softer, more specific form, beginning with what you feel and what you need.",
        "season my words with grace so hard truths can be heard",
        "Which hard truth have you been carrying, and how could it be said in a way that invites hearing?"],
      ["Repairing After a Blowup", "repair after a painful blowup",
        "After a blowup there is often a cold politeness that can last for days, where the argument is over but nothing has actually been repaired.",
        "Repair means returning to each other with a specific apology for your part, curiosity about his experience, and a small agreement about next time, and it matters more than never arguing at all.",
        "If there is an unrepaired argument between you, take one step toward repair today, even if it is only naming that you do not want to leave it like this.",
        "give me courage to seek reconciliation before I seek to be right",
        "What does repair usually look like after your arguments, and what is missing from it?"],
      ["A Different Way to Disagree", "a different way to disagree",
        "You will not agree about everything, and a peaceful marriage is not one without disagreement but one where disagreement does not feel dangerous.",
        "Living at peace as far as it depends on you means tending your own triggers, pauses and repairs faithfully, while being honest that peace also requires willingness from both sides.",
        "Choose one practice from this week, pausing, softening or repairing sooner, and decide how you will keep it alive in the month ahead.",
        "make me a peacemaker in my own home, as far as it depends on me",
        "What would disagreeing well look like in your marriage, in practice rather than in theory?"],
    ],
  },
  {
    slug: "the-man-everybody-else-gets",
    title: "The Man Everybody Else Gets",
    phrase: "a marriage where his best self seems reserved for everyone else",
    refs: ["Psalm 139:23-24", "Lamentations 3:22-24", "Proverbs 24:3-4", "Matthew 7:7-11", "Micah 6:8"],
    days: [
      ["The Charm Everyone Else Sees", "the warmth everyone else receives",
        "He is patient with colleagues, funny with friends and generous with neighbours, and then the front door closes and you get the tired, distracted version.",
        "Watching your husband give his best to everyone outside the home breeds a particular resentment, because it suggests he is capable of warmth and simply does not bring it home.",
        "Write down one recent moment when you watched him be warm with others and felt the contrast, describing it plainly without building a case.",
        "search my heart and show me what this contrast is stirring in me",
        "When do you most notice the difference between the man others get and the man who comes home?"],
      ["Resentment You Feel Ashamed Of", "resentment you feel ashamed of",
        "Resentment often arrives with shame attached, because you know his work matters and his kindness to others is real, and still you feel left with the leftovers.",
        "Resentment is usually a signal about an unmet need rather than a character flaw, and bringing it into the light, first before God and then in honest words, keeps it from fermenting into contempt.",
        "Name the need underneath your resentment in one sentence, such as wanting to feel chosen, noticed or simply enjoyed.",
        "meet me in my resentment with mercy rather than shame",
        "What need is your resentment trying to tell you about?"],
      ["What Home Has Been Missing", "what home has been missing",
        "Home may have become the place where he recovers from being his best self elsewhere, which quietly makes you the audience for exhaustion rather than a partner in joy.",
        "A house is built by wisdom over time, and part of that wisdom is noticing what home has been missing, perhaps unhurried conversation, appreciation, or simply his attention before his phone.",
        "List two specific things home has been missing, choosing moments and behaviours rather than general complaints.",
        "give us wisdom to build a home where we both bring our best",
        "What exactly has home been missing that everyone else seems to receive?"],
      ["Asking Without Begging", "asking clearly without begging",
        "Asking for warmth can feel humiliating, as though love that has to be requested is not worth having, so many women hint, withdraw or explode instead.",
        "A clear, specific request is not begging, and asking for twenty unhurried minutes, or for his phone to stay in another room during dinner, gives him a door he can actually walk through.",
        "Make one clear, kind and specific request today, and resist the urge to soften it into a hint or sharpen it into an accusation.",
        "help me ask clearly and kindly, trusting you with the answer",
        "What specific request have you been hinting at instead of asking for plainly?"],
      ["Watching for Change at Home", "watching for change where it matters most",
        "Change, if it comes, will probably be small at first, a question asked at dinner, a phone put down, a joke shared in the kitchen.",
        "Watching for change at home means noticing and receiving small shifts without dismissing them, while staying honest if patterns do not move and support from outside the marriage becomes necessary.",
        "Notice one small sign of warmth at home this week and acknowledge it warmly, letting encouragement do its quiet work.",
        "teach us to act justly, love mercy and walk humbly in our own home",
        "What small change at home would mean the most to you, and how will you receive it when it comes?"],
    ],
  },
  {
    slug: "still-single-still-becoming",
    title: "Still Single, Still Becoming",
    phrase: "a single life that others keep treating as unfinished",
    refs: ["Psalm 68:6", "Psalm 27:13-14", "Ecclesiastes 3:1-8", "Psalm 139:13-16", "John 15:12-15", "Song of Songs 8:6-7", "Philippians 1:6"],
    days: [
      ["The Seat Beside You", "the empty seat beside you",
        "It might be a wedding, a church service or a family photograph, and the empty seat beside you suddenly feels like the loudest thing in the room.",
        "Loneliness in singlehood is real and deserves honesty, and it is not evidence that your life is on hold or that God has overlooked you while blessing everyone else.",
        "When the empty seat aches today, name one way your life is full and meaningful right now, without using it to silence the ache.",
        "set me in family and friendship where I am known and loved",
        "Where does the empty seat beside you ache most, and what do you wish people understood about it?"],
      ["Questions at Family Gatherings", "the questions that follow you home",
        "So, is there anyone special, an aunt asks over the serving dishes, and you smile while something in you quietly braces.",
        "Other people's questions often say more about their script for a woman's life than about your worth, and you are allowed to answer briefly, change the subject, or protect your heart without apology.",
        "Prepare one calm, brief answer for the question you dread most, so you are not composing it under pressure at the table.",
        "give me courage to wait for your goodness without living for other people's timelines",
        "Which question follows you home from family gatherings, and how would you like to answer it next time?"],
      ["Grieving a Timeline", "grief for the timeline you imagined",
        "You may have imagined marriage by twenty eight and children by thirty two, and the calendar has moved past those numbers without asking your permission.",
        "Grieving a timeline is grieving a real loss, the imagined years that will not happen in that order, and grief named honestly loses some of its power to shame you.",
        "Write a few honest lines about the timeline you imagined and what its passing has cost you, then close the notebook gently.",
        "hold my grief for the years I imagined and show me the season I am in",
        "What part of the imagined timeline is hardest to release, and why?"],
      ["A Life That Is Not on Hold", "a life that is not on hold",
        "It is possible to spend years in a waiting room of your own making, postponing the home, the trip, the study or the joy until someone arrives to share it.",
        "Your life is not a rehearsal for marriage, and the woman God formed, with her gifts, work, friendships and callings, is fully present tense whether or not a husband joins the story.",
        "Choose one thing you have been postponing until marriage and take a first small step toward it this week.",
        "remind me that I am fearfully and wonderfully made for this present life",
        "What have you been postponing until you are married, and what would beginning it now look like?"],
      ["Friendship as Real Family", "friendship that carries real weight",
        "Friends who know your story, celebrate your news and sit with you in hospital waiting rooms are not a consolation prize for the family you do not yet have.",
        "Jesus called his followers friends, and friendship in Scripture carries covenant weight, so investing in friends who carry real weight in your life is building family, not marking time.",
        "Thank one friend today for a specific way she or he has carried weight in your life, and consider how you can invest back.",
        "bless the friends who are family to me and help me love them well",
        "Who are the friends carrying real weight in your life, and how are you tending those friendships?"],
      ["Desire Without Shame", "desire held without shame",
        "Wanting marriage, companionship and physical closeness does not make you desperate or unspiritual, however often you have been told to simply be content.",
        "Desire held without shame can be brought honestly to God, neither worshipped as the thing that will complete you nor buried as though wanting were a failure of faith.",
        "Write an honest prayer about your desire for marriage, saying the unedited version first and trusting God with it.",
        "receive my desire without shame and keep it from becoming my master",
        "What would you say to God about your desire for marriage if you stopped editing yourself?"],
      ["Becoming in This Season", "becoming in this present season",
        "Still single and still becoming can both be true, because the woman you are becoming in this season is not a draft of some future, married self.",
        "The God who began a good work in you is completing it in this season too, through work, friendship, faith and the particular freedoms and sorrows of your actual life.",
        "Name one way you have grown in this season that you would not trade away, and thank God for it specifically.",
        "complete the good work you have begun in me, in this season and not only the next",
        "Who are you becoming in this season, and what part of that becoming do you want to protect?"],
    ],
  },
  {
    slug: "mothering-without-a-partner",
    title: "Mothering Without a Partner",
    phrase: "a home where one mother carries what two people were meant to share",
    refs: ["Isaiah 40:28-31", "Lamentations 3:22-23", "Matthew 6:25-34", "John 8:1-11", "Galatians 6:2", "Deuteronomy 6:6-7", "Psalm 4:8", "Mark 6:31", "Zechariah 4:10", "Proverbs 31:25"],
    days: [
      ["The Weight You Carry Alone", "the weight you carry alone",
        "You are the one who remembers the dentist appointments, the school forms, the empty fridge and the birthday presents, and there is no one to hand any of it to at the end of the day.",
        "Carrying alone what was meant to be shared is genuinely heavy, and acknowledging the weight is not complaining but telling the truth about a load that deserves support.",
        "Write down everything you are carrying this week, and circle one item that could be shared, delayed or dropped.",
        "renew my strength for the weight I carry and show me where help can come from",
        "Which part of the load feels heaviest right now, and who knows that you are carrying it?"],
      ["Mornings That Start Before You Are Ready", "mornings that start before you are ready",
        "The alarm goes, a child is already calling, lunches need making, and your own heart has not yet had a single quiet minute to arrive in the day.",
        "Mercies that are new every morning are not a slogan for mothers who wake up tired, and they mean the day can be received in pieces rather than conquered all at once.",
        "Claim two quiet minutes before the household wakes, or before you open your phone, and let them belong to you and to God.",
        "meet me in the early morning with mercies that are new today",
        "What would a gentler beginning to your mornings look like, even by five minutes?"],
      ["Money, Worry and the Next Bill", "money worry and the next bill",
        "The bill arrives, the shoes are suddenly too small, and the arithmetic of one income runs in your head while you are trying to sleep.",
        "Financial pressure on a single mother is not a faith problem to be scolded but a real burden to be carried wisely, with honest budgeting, available support and freedom from shame about needing either.",
        "Take one practical step today, opening the unopened letter, listing what is due, or asking about support you may be entitled to.",
        "provide for our needs and quiet the worry that runs through my nights",
        "What is the money worry you keep rehearsing, and what is one practical step toward it?"],
      ["When Judgement Stings", "the judgement that stings",
        "It might be a comment at church, a look at the school gate, or a form that assumes a father in the home, and suddenly you feel assessed rather than supported.",
        "Jesus refused to join the condemnation of a woman others were ready to stone, and the judgement you absorb from people is not the verdict God speaks over your family.",
        "When a judgemental comment lands today, answer it inwardly with one true sentence about the mother you are and the family you are raising.",
        "shield my heart from judgement and let me hear your mercy instead",
        "Whose judgement stings most, and what do you wish they could see about your family?"],
      ["Asking for Help Without Apology", "asking for help without apology",
        "Asking for help can feel like admitting defeat, so you say you are fine while quietly drowning in school runs, work shifts and broken sleep.",
        "Carrying each other's burdens is described as fulfilling the law of Christ, which means letting others carry some of yours gives them a way to obey, not a reason to pity you.",
        "Ask one trusted person for one specific help this week, a lift, a meal, an hour of childcare, and receive it without apologising.",
        "give me humility to ask for help and friends who carry burdens gladly",
        "What specific help would make this week lighter, and who could you ask?"],
      ["Loving Your Children in the Ordinary", "love shown in ordinary moments",
        "Love in your house probably looks like packed lunches, homework at the kitchen table, and showing up tired to the school concert anyway.",
        "Children are formed in ordinary rhythms far more than in grand gestures, and the steady, unglamorous love you give daily is doing deeper work than you can see.",
        "Choose one ordinary moment today to be fully present with your child, phone down, even if it lasts only ten minutes.",
        "bless the ordinary moments where my children learn they are loved",
        "Which ordinary moment with your children do you most want to protect and savour?"],
      ["The Loneliness After Bedtime", "loneliness after the children sleep",
        "The children are finally asleep, the house is quiet, and there is no adult to tell about the funny thing your daughter said or the worry you are carrying.",
        "Evening loneliness after a full day of being needed is one of the quiet griefs of single motherhood, and it deserves companionship, whether through friends, church family or honest prayer in the quiet.",
        "Reach out to one friend this evening, even briefly, rather than letting the quiet convince you that you are forgotten.",
        "be near me in the quiet house and bring companionship into my evenings",
        "What do the evenings after bedtime stir in you, and who could share some of them?"],
      ["Rest for a Mother Who Never Clocks Off", "rest that does not wait for permission",
        "There is no shift change in your house, and rest can feel like something other mothers with partners are allowed to have.",
        "Jesus invited his tired disciples to come away and rest, and a mother who never clocks off needs rest that is planned and protected rather than stolen and apologised for.",
        "Plan one real rest this week, however small, and treat it as an appointment you keep for your family's sake as well as your own.",
        "teach me to rest without guilt, as you taught your tired disciples",
        "What would genuine rest look like for you in this season, and what keeps postponing it?"],
      ["Victories Nobody Applauds", "victories nobody applauds",
        "Nobody applauds the bills paid on time, the fever nursed through the night, or the homework battle survived without tears, and yet these are the victories your family is built on.",
        "The day of small things is not to be despised, and heaven's accounting of your mothering includes every unseen faithfulness that no one else was there to witness.",
        "Write down three quiet victories from recent weeks and thank God for each one by name.",
        "remind me that you see the victories nobody else applauds",
        "What quiet victories have you achieved lately that deserve to be named and celebrated?"],
      ["A Future You Are Building", "the future you are quietly building",
        "Brick by brick, term by term, you are building a future for your children and for yourself, even on the days it feels like mere survival.",
        "Clothed with strength and dignity, you can laugh at the days to come, not because they will be easy but because the God who has carried your family this far is not finished.",
        "Name one hope for your family's future and one small step toward it that you can take this month.",
        "clothe me with strength and dignity as I build our future",
        "What future are you quietly building for your children and for yourself?"],
    ],
  },
  {
    slug: "when-the-baby-hasn-t-come",
    title: "When the Baby Hasn't Come",
    phrase: "a marriage living with the grief of childlessness",
    refs: ["1 Samuel 1:9-18", "Psalm 42:3-5", "Psalm 13:1-6", "Psalm 139:13-16", "Ecclesiastes 4:9-12", "Romans 8:24-25", "Isaiah 40:28-31"],
    days: [
      ["The Empty Room in Your Heart", "the empty room in your heart",
        "There may be a room in the house, or only a room in your heart, that you had furnished with a child who has not come.",
        "The grief of childlessness is a real bereavement for a life that was loved in advance, and it deserves the same tenderness you would offer any other loss.",
        "Give the grief a few honest minutes today, perhaps writing what you had hoped for, and let it be named rather than managed.",
        "meet me in the empty room of my heart with your nearness",
        "What have you lost in this waiting that others may not recognise as a loss?"],
      ["Gatherings That Hurt to Attend", "gatherings that hurt to attend",
        "Baby showers, family lunches and church dedications can feel like walking through a field of small explosions, smiling while you brace for the next question.",
        "You are allowed to protect your heart at gatherings, to leave early, to skip some entirely, and to tell trusted people why, without that making you bitter or faithless.",
        "Decide in advance how you will handle the next difficult gathering, including an exit plan you can use without guilt.",
        "give me wisdom and gentleness for gatherings that hurt to attend",
        "Which gatherings are hardest right now, and what protection does your heart need there?"],
      ["Prayers That Feel Unanswered", "prayers that feel unanswered",
        "You have prayed the same prayer in clinics, in church and in the dark, and heaven's silence can start to feel like an answer you cannot bear.",
        "Hannah prayed out of deep anguish and was misunderstood, yet she kept speaking to God, and lament like hers and the psalmist's is not weak faith but honest faith under strain.",
        "Pray the unedited prayer today, the one with the anger and the questions in it, and let God hear the real version.",
        "hear my unedited prayers and hold me in the silence that follows",
        "What do you most want to say to God about this waiting that you have been afraid to say?"],
      ["Your Body Is Not Your Enemy", "peace with your own body",
        "Month after month, your body can start to feel like the opponent, the place where hope goes to be disappointed.",
        "Your body is fearfully and wonderfully made even in this sorrow, and treating it with kindness, rest and care is part of grieving well rather than a betrayal of hope.",
        "Do one kind thing for your body today, a walk, a nourishing meal or an early night, simply as care rather than as strategy.",
        "help me make peace with my body and receive it as your good work",
        "How has this waiting changed the way you feel about your own body?"],
      ["Marriage Beyond the Waiting", "marriage beyond the waiting",
        "When every month is organised around hope and disappointment, a marriage can shrink into a project, and the two of you can forget you were lovers and friends first.",
        "Your marriage is more than the waiting it contains, and tending companionship, laughter and tenderness now is not giving up on a child but refusing to lose each other in the meantime.",
        "Plan one small pleasure together this week that has nothing to do with treatment, timing or talking about the future.",
        "protect our marriage and help us enjoy each other beyond the waiting",
        "What parts of your marriage have been crowded out by the waiting, and how could they be tended again?"],
      ["Hope That Does Not Deny Grief", "hope that does not deny grief",
        "Hope and grief can feel like enemies, as though hoping means you must not cry and crying means you have stopped believing.",
        "Biblical hope waits patiently for what is not yet seen, and it can sit in the same heart as tears, because hope is trust in God rather than a prediction about outcomes.",
        "Name one hope you are still holding and one grief you are still carrying, and bring both to God in the same prayer.",
        "teach me hope that does not deny grief and grief that does not kill hope",
        "What are you still hoping for, and what are you grieving, at the same time?"],
      ["A Meaningful Life, Whatever Comes", "meaning in the life you have now",
        "Whatever the coming years hold, your life is already meaningful, in your marriage, your work, your friendships and the people your love reaches.",
        "Those who wait on God renew their strength for the life in front of them, and a meaningful life now is not a consolation prize but the ground from which any future will be lived.",
        "Name two ways your life is already bearing fruit, and consider one way to invest in them further this season.",
        "renew my strength for the life I have now, whatever comes next",
        "Where is your life already meaningful and fruitful, even in this waiting?"],
    ],
  },
  {
    slug: "loving-his-family-without-losing-my-peace",
    title: "Loving His Family Without Losing My Peace",
    phrase: "a marriage stretched between two families' expectations",
    refs: ["Genesis 2:24", "Proverbs 19:20", "Ruth 1:16-17", "Proverbs 4:23", "Psalm 133:1", "Romans 12:18", "Joshua 24:15"],
    days: [
      ["Between Two Homes", "life between two homes",
        "You married a man and, as every married woman discovers, you also married into a family's habits, expectations and unspoken rules.",
        "Life between two homes asks for a new loyalty that does not dishonour the old one, and finding that balance is a normal, if painful, part of becoming your own household.",
        "Name one expectation from his family that you have absorbed without choosing, and consider whether it actually belongs in your home.",
        "help me honour his family without losing the household we are building",
        "Where do you feel most stretched between his family's expectations and your own home?"],
      ["When Advice Feels Like Control", "advice that feels like control",
        "Advice about your children, your cooking or your spending arrives warmly wrapped, and somehow leaves you feeling managed rather than loved.",
        "Listening to advice and accepting instruction can be wisdom, and discernment decides which counsel to receive, which to thank politely, and which to leave at the door.",
        "Practise one gracious response for unwanted advice, thanking the giver while quietly keeping your own decision.",
        "give me discernment to receive good counsel and release the rest",
        "Which advice feels most like control, and how would you like to respond to it?"],
      ["Loyalty That Protects Your Marriage", "loyalty that protects your marriage",
        "The hardest moments come when his family's wishes and your needs pull in opposite directions, and you watch to see where his loyalty will land.",
        "Leaving and cleaving means your marriage is the primary household now, and loyalty that protects it can still be kind to parents, especially when the two of you present decisions together.",
        "Talk with your husband about one upcoming family decision and agree together how you will present it as a united household.",
        "make us one household, loyal to each other and kind to our families",
        "When have you felt most protected by your husband's loyalty, and when most exposed?"],
      ["Boundaries Spoken with Love", "boundaries spoken with love",
        "Boundaries with in-laws can feel like declarations of war, so many women swallow discomfort until it comes out as resentment or tears.",
        "Guarding your heart is wisdom, and a boundary spoken early, warmly and clearly protects relationships far better than silent endurance followed by explosion.",
        "Choose one small boundary to state kindly this week, such as how visits are arranged or which topics stay private.",
        "teach me boundaries that are clear, kind and spoken in love",
        "Which boundary would most protect your peace, and what makes it hard to say?"],
      ["Holidays Without the Dread", "holidays without the dread",
        "Holidays can arrive with a familiar dread, the travel, the comparisons, the comments about your children or your home, and the long drive back in silence.",
        "Unity is pictured as a blessing, and holidays shaped with honest planning, agreed limits and room to rest can become occasions you approach with peace rather than dread.",
        "Plan the next family gathering together in advance, including how long you will stay and how you will look after each other there.",
        "bless our family gatherings with unity and give us peace in planning them",
        "What makes holidays with his family hardest, and what would help you face the next one with peace?"],
      ["What You Can Release", "what you can finally release",
        "You cannot control whether his mother approves of you, whether his siblings include you, or whether old family patterns ever change.",
        "Living at peace as far as it depends on you means releasing what was never yours to carry, other people's opinions, moods and approval, while tending faithfully to your own part.",
        "Write down one thing about his family you have been trying to control, and consciously hand it to God in prayer.",
        "help me release what I cannot control and tend what is mine",
        "What have you been carrying about his family that was never yours to carry?"],
      ["Peace in Your Own House", "peace in your own house",
        "At the end of the day you close your own front door, and the atmosphere inside it is the one your children will remember.",
        "Choosing whom your household will serve, in its rhythms, values and kindness, is how peace in your own house is built, whatever the wider family makes of your choices.",
        "Choose one small rhythm that makes your house feel peaceful, and protect it this week as a household decision.",
        "let peace rule in our house as we choose to serve you together",
        "What would peace in your own house look like, regardless of his family's opinions?"],
    ],
  },
  {
    slug: "when-your-children-no-longer-need-you-the-same-way",
    title: "When Your Children No Longer Need You the Same Way",
    phrase: "a home growing quieter as children become independent",
    refs: ["Ecclesiastes 3:1-8", "Isaiah 43:19", "Genesis 2:24", "Psalm 92:12-15", "Philippians 3:13-14"],
    days: [
      ["The Quieter House", "the quieter house",
        "The house that once echoed with homework battles and slammed doors is quieter now, and the quiet can feel like both relief and loss in the same hour.",
        "There is a season for everything, and a quieter house is not an empty life but a changed one, where grief for the noisy years and gratitude for grown children can share the same rooms.",
        "Walk through your home slowly today and thank God for one memory held in each room you pass.",
        "meet me in the quieter house with gratitude and comfort together",
        "What do you miss most about the noisy years, and what do you quietly enjoy about the quiet?"],
      ["Who You Are Beyond the School Run", "who you are beyond being needed daily",
        "For years your identity arrived each morning as a list of other people's needs, and now the list is shorter and the mirror asks a new question.",
        "God is doing a new thing in this season too, and rediscovering who you are beyond being needed daily is not selfishness but the next chapter of a life he is still writing.",
        "Write down three things you once loved doing that motherhood crowded out, and circle the one that still calls to you.",
        "show me the new thing you are doing in me in this season",
        "Who are you, underneath the years of being needed every day?"],
      ["Letting Them Fly Without Letting Go of Love", "loving adult children with open hands",
        "Adult children make choices you would not make, live further away than you hoped, and call less often than your heart would like.",
        "Loving adult children with open hands means releasing control while keeping affection, offering wisdom when invited and blessing their households as you once asked others to bless yours.",
        "Send one warm, pressure free message to an adult child today, asking for nothing and simply expressing love.",
        "teach me to love my grown children with open hands and a peaceful heart",
        "Where is letting go hardest with your adult children, and what would open handed love look like there?"],
      ["Rediscovering Your Own Interests", "interests that are yours again",
        "Somewhere between the school runs and the caring years, your own interests were packed away like clothes that no longer fitted the life you were living.",
        "Bearing fruit in a later season is pictured as flourishing, and returning to interests that are yours again, study, gardening, music, friendship, is part of that fruitfulness rather than a distraction from it.",
        "Take one small step back toward an old interest this week, a class enquiry, a library visit, or an hour with your hands in the soil.",
        "help me flourish in this season and rediscover what delights me",
        "Which interest have you packed away that you would love to unpack now?"],
      ["Companionship in a New Season", "companionship in a new season",
        "With children launched, many couples look at each other across a quieter table and realise they have been co managers for years and companions only in passing.",
        "Pressing on toward what lies ahead includes rediscovering companionship with your husband, or deepening friendship and community, as a gift of this season rather than a problem to solve.",
        "Plan one enjoyable outing this week, with your husband or a friend, chosen purely for pleasure.",
        "give me companionship and purpose as I press on into this season",
        "What companionship do you long for in this new season, and how could it grow?"],
    ],
  },
  {
    slug: "the-mother-i-wanted-to-be",
    title: "The Mother I Wanted to Be",
    phrase: "a motherhood measured against an imagined ideal",
    refs: ["Lamentations 3:22-24", "Psalm 103:8-14", "Ephesians 4:29", "Colossians 3:21", "Deuteronomy 6:6-7", "2 Corinthians 12:9", "Micah 6:8"],
    days: [
      ["The Mother in Your Imagination", "the mother you imagined you would be",
        "She was patient, organised and endlessly creative, the mother in your imagination, and she has been quietly grading your real mothering ever since.",
        "The imagined mother had no sleepless nights, no money worries and no history of her own, and measuring a real woman against her is a recipe for shame rather than growth.",
        "Describe the mother you imagined, then write one sentence of compassion to the real mother you have been.",
        "free me from measuring myself against an imagined mother",
        "What does the mother in your imagination look like, and where did that picture come from?"],
      ["Guilt That Follows You to Bed", "guilt that follows you to bed",
        "The house is finally quiet and the replay begins, the snapped words, the missed recital, the evening you were too tired to be present.",
        "God is compassionate and gracious and remembers that we are dust, and guilt that leads to repair is useful while guilt that only rehearses failure at midnight is a burden he never asked you to carry.",
        "Before sleep tonight, name one thing you regret and one thing you did with love today, and hand both to God.",
        "quiet the guilt that follows me to bed and let me rest in your compassion",
        "Which regrets replay most often at night, and what do they need, repair or release?"],
      ["Words You Wish You Could Take Back", "words you wish you could take back",
        "Every mother has sentences she wishes she could pull back out of the air, spoken in exhaustion or fear to the children she loves most.",
        "Words that build up are the goal, and where words have torn down, honest apology to a child is powerful modelling, teaching them that love repairs rather than pretends.",
        "If there are words you regret, apologise to your child simply and specifically, without making them comfort you.",
        "give me words that build my children up and courage to repair the rest",
        "Which words do you wish you could take back, and what would repair sound like?"],
      ["Repairing with Your Children", "repair with your children",
        "Repair might be a conversation with a teenager, a letter to an adult child, or simply showing up differently from today onward.",
        "Parents are warned not to embitter their children, and repair, however late, honours that warning by taking responsibility without demanding instant forgiveness in return.",
        "Take one step of repair today, a message, an invitation or a changed pattern, and let it be complete without controlling the response.",
        "help me repair with my children with humility and patience",
        "What repair with your children is possible now, and what is the first step?"],
      ["What Your Children Actually Remember", "what your children actually remember",
        "Children rarely remember the perfect birthday party in detail, and they remember being read to, being defended, and the way home felt when they walked in.",
        "Faith and love are passed on in ordinary rhythms, sitting, walking, lying down and rising, and your children have been receiving more from your ordinary faithfulness than your guilt allows you to see.",
        "Ask a child, or imagine asking, what they remember fondly about home, and let the answer surprise you.",
        "show me what my children actually remember and let it heal my guilt",
        "What do you think your children actually remember about being mothered by you?"],
      ["Grace for the Mother You Are", "grace for the mother you are",
        "The mother you are has loved imperfectly in real circumstances, through tiredness, limitation and her own unhealed places.",
        "Grace is sufficient and power is made perfect in weakness, which means your children's story was never resting solely on your performance as a mother.",
        "Write one sentence beginning with the words, by grace I am a mother who, and finish it truthfully and kindly.",
        "let your grace be sufficient for the mother I am",
        "What would change if you believed grace, not perfection, was carrying your children?"],
      ["Loving Them in the Season You Have", "loving them in this present season",
        "You cannot mother your children in the season that has passed, and you can love them wholeheartedly in the season that is actually here.",
        "Acting justly, loving mercy and walking humbly is a beautiful summary of mothering in any season, whether your children are toddlers at your feet or adults across the country.",
        "Choose one act of love suited to this season, a call, a meal, a prayer by name, and do it this week.",
        "help me love my children well in the season I actually have",
        "What does loving your children well look like in this present season?"],
    ],
  },
  {
    slug: "learning-to-live-after-losing-him",
    title: "Learning to Live After Losing Him",
    phrase: "a widowhood being lived one ordinary day at a time",
    refs: ["John 11:32-36", "Psalm 34:18", "Psalm 42:11", "Isaiah 41:10", "Psalm 4:8", "Galatians 6:2", "Ecclesiastes 3:1-8", "Proverbs 3:5-6", "Lamentations 3:22-24", "John 11:25-26", "Romans 12:15", "Ecclesiastes 2:24", "Isaiah 43:19", "1 Corinthians 13:13"],
    days: [
      ["The Absence in Ordinary Things", "absence in ordinary things",
        "Grief hides in ordinary things, his mug in the cupboard, the programme you watched together, the joke you turn to tell him before remembering.",
        "Jesus wept at the grave of his friend even knowing resurrection was coming, so your tears at ordinary absences are not a lack of faith but the shape love takes when someone is gone.",
        "Let one ordinary moment of absence be felt fully today, without rushing to distract yourself from it.",
        "weep with me in the ordinary absences and hold me close",
        "Which ordinary thing catches you most often with his absence?"],
      ["The Chair, the Cup, the Side of the Bed", "the small places that hold his absence",
        "His chair, his cup, his side of the bed, the small geography of a shared life keeps announcing that he is not there.",
        "God is close to the brokenhearted in exactly these small places, and there is no timetable for when a chair becomes just a chair again.",
        "Choose one small place that holds his absence and sit with it kindly today, perhaps placing flowers nearby or simply acknowledging it in prayer.",
        "be close to my broken heart in the small places of our home",
        "Which small place in your home holds his absence most strongly?"],
      ["Grief That Arrives Without Warning", "grief that arrives without warning",
        "You can be coping well in the supermarket and undone by a song in the car park, because grief keeps its own schedule.",
        "Speaking to your downcast soul with hope, as the psalmist did, is not denying the wave but remembering, while it passes, that waves do pass and you are held.",
        "When a wave of grief arrives, name it to God in one honest sentence and let yourself ride it rather than fight it.",
        "hold me when grief arrives without warning and steady my soul",
        "What tends to trigger the waves of grief, and what helps you through them?"],
      ["Paperwork While Your Heart Is Breaking", "paperwork in the middle of grief",
        "Forms, accounts, certificates and phone calls arrive with deadlines, as though administration had any respect for a breaking heart.",
        "God promises strength and help to fearful people, and accepting practical help with paperwork, from family, friends or professionals, is wisdom rather than weakness in this season.",
        "Choose one piece of paperwork to deal with today, or one person to ask for help with it, and let the rest wait.",
        "uphold me with your hand through the paperwork and the decisions",
        "Which practical task feels most overwhelming, and who could help you carry it?"],
      ["Sleeping in a Quieter House", "sleeping in a quieter house",
        "Nights can be the hardest, the quiet house, the wide bed, and the thoughts that arrive when there is nothing left to distract you.",
        "Lying down in peace is possible even here, not because the loss is small but because the God who watches over you does not sleep when you finally do.",
        "Create one gentle night time ritual, a psalm read aloud, a warm drink, a prayer of handing the day over, and keep it tonight.",
        "give me peace as I lie down in the quieter house",
        "What are nights like for you now, and what small ritual might soften them?"],
      ["When People Stop Asking", "the silence after people stop asking",
        "In the early weeks everyone asked how you were, and then life moved on for them while yours stayed changed forever.",
        "Carrying each other's burdens is a long obedience, and it is right to tell trusted people that you still need asking, still need including, still need remembering.",
        "Tell one trusted person honestly how you are doing this week, rather than giving the automatic answer.",
        "bring people who keep asking and keep carrying this with me",
        "Who has kept showing up for you, and who do you wish would ask again?"],
      ["Memories That Comfort and Cut", "memories that comfort and cut",
        "A photograph can make you smile and cry in the same minute, because memory is both the treasure and the wound.",
        "There is a time to weep and a time to laugh, and memories that comfort and cut are doing both kinds of holy work in a grieving heart.",
        "Spend a few minutes with a favourite photograph or story of him today, letting gratitude and sorrow sit together.",
        "bless my memories, the comforting and the cutting alike",
        "Which memory comforts you most, and which still cuts the deepest?"],
      ["Money and the Life You Must Relearn", "relearning the practical side of life",
        "Budgets, repairs, driving routes and decisions he used to carry now sit on your side of the table, and relearning them can feel like another loss.",
        "Trusting God with all your heart includes the practical side of life, and learning new skills slowly, with help where you need it, is part of how this new life takes shape.",
        "Choose one practical thing to learn or sort this week, and ask for help with it without shame.",
        "direct my paths as I relearn the practical side of life",
        "Which practical part of life feels hardest to relearn, and what help is available?"],
      ["Anniversaries and Hard Dates", "anniversaries and hard dates",
        "Birthdays, anniversaries and the date itself approach on the calendar like weather you can see coming from a long way off.",
        "Mercies new every morning include hard dates, and planning gently for them, with people, rest and permission to grieve, is kinder than hoping they will somehow not hurt.",
        "Look at the next hard date on your calendar and plan one gentle way to mark it and one person to have near.",
        "meet me with new mercies on the hard dates ahead",
        "Which dates are hardest, and how would you like to mark the next one?"],
      ["Faith When the Prayers Did Not Save Him", "faith after unanswered prayers for healing",
        "You prayed for healing with everything you had, and he died anyway, and that sentence sits in your faith like a stone.",
        "Jesus spoke of resurrection to a grieving sister before he raised her brother, and honest questions brought to God are part of faith after loss rather than its opposite.",
        "Bring your hardest question about his death to God in prayer today, without tidying it up first.",
        "hold my faith and my questions together after prayers that were not answered as I hoped",
        "What question about his death do you most need to bring honestly to God?"],
      ["Letting Others Carry Some of It", "letting others carry some of the weight",
        "You may have become the strong one everyone admires, which can make it strangely hard to let anyone see you need carrying too.",
        "Mourning with those who mourn is the church's calling, and letting others carry some of the weight, meals, lifts, company, prayer, lets them answer that calling in your life.",
        "Accept or request one concrete kindness this week, and receive it without immediately repaying it.",
        "teach me to let others mourn with me and carry some of this",
        "What weight could someone else carry for you this week if you let them?"],
      ["Small Pleasures Without Guilt", "small pleasures without guilt",
        "A good meal, a funny programme, an afternoon with friends, and then the guilt arrives, as though enjoying anything betrayed his memory.",
        "Finding satisfaction in ordinary gifts is commended in Scripture, and small pleasures without guilt are signs of life returning, not of love diminishing.",
        "Enjoy one small pleasure today on purpose, and thank God for it without apologising.",
        "free me to receive small pleasures as gifts rather than betrayals",
        "Which small pleasure have you been denying yourself out of guilt?"],
      ["A Daily Life Taking Shape", "a daily life taking shape again",
        "Slowly, almost imperceptibly, a daily life is taking shape, new routines, new competence, mornings that no longer begin with shock.",
        "God makes a way in the wilderness, and the shape your life is taking, however different from the one you planned, is still a life he is present in and blessing.",
        "Name two signs that a daily life is taking shape, and thank God for the strength they represent.",
        "make a way in my wilderness as a daily life takes shape again",
        "What signs do you see that a daily life is taking shape again?"],
      ["Love That Remains, Life That Continues", "love that remains as life continues",
        "Love for him does not end because life continues, and continuing to live does not diminish the love that remains.",
        "Faith, hope and love remain, and the love you carry for him can become part of how you love others, with a tenderness that only those who have lost can offer.",
        "Write a few lines about what his love taught you that you want to carry into the years ahead.",
        "let love remain in me as life continues, and make it fruitful",
        "What has loving him, and losing him, taught you about love itself?"],
    ],
  },
  {
    slug: "am-i-allowed-to-love-again",
    title: "Am I Allowed to Love Again?",
    phrase: "a widow's heart wondering about love after loss",
    refs: ["Ecclesiastes 3:1-8", "Ruth 1:16-17", "Ruth 2:10-12", "Psalm 127:3-5", "Proverbs 4:23", "Song of Songs 8:6-7", "Isaiah 43:19"],
    days: [
      ["A Question You Whisper", "the question you whisper to yourself",
        "Am I allowed to love again is a question many widows whisper, as though wanting companionship needed permission from the past.",
        "There is a season for everything, including mourning and, for some, loving again, and asking the question honestly is not betrayal but part of discerning the season you are in.",
        "Write the question down and sit with it in prayer, noticing whether guilt, hope or fear speaks loudest.",
        "answer my whispered question with your kindness and clarity",
        "What makes the question of loving again feel forbidden, and whose voice is that?"],
      ["Loyalty to the One You Lost", "loyalty to the one you lost",
        "Loyalty to your late husband is woven into your identity, and the thought of another man can feel like breaking a promise you still keep.",
        "Ruth's loyalty to Naomi led her into a new story she could not have imagined, and loyalty to the one you lost can be honoured in memory and gratitude without requiring your future to stay empty.",
        "Name one way you will always honour his memory, whatever the future holds, and let that settle something in you.",
        "help me honour his memory with loyalty that does not imprison my future",
        "How do you want to honour his memory in whatever future God gives you?"],
      ["When Someone Kind Appears", "kindness that stirs unexpected feelings",
        "It might be a widower at church, a colleague, or an old friend, and his kindness stirs feelings you thought had been buried with your husband.",
        "Boaz noticed Ruth and spoke kindly to her, and kindness that stirs unexpected feelings can be received slowly and honestly, without rushing to name what it is or to shut it down in panic.",
        "Notice your feelings without judging them today, and talk them over with one trusted friend if they persist.",
        "give me wisdom and peace about the feelings kindness has stirred",
        "What feelings have surprised you recently, and what do they tell you about your heart?"],
      ["Your Children's Hearts", "your children and their feelings",
        "Your children may welcome the idea of you loving again or may struggle with it, and their reactions can weigh heavily on your own discernment.",
        "Children are a heritage to be cherished, and their feelings deserve tender listening, while the decision about your future remains yours before God rather than theirs to grant or withhold.",
        "If it is appropriate, open a gentle conversation with your children about how they are doing, listening more than explaining.",
        "bless my children's hearts and give us honest, tender conversation",
        "How are your children responding to the possibility of you loving again?"],
      ["Moving Slowly and Honestly", "moving slowly and honestly",
        "Loneliness can rush what wisdom would take slowly, and grief can make any kindness feel like rescue.",
        "Guarding your heart means moving slowly and honestly, letting character reveal itself over time, keeping trusted friends in the picture, and refusing to be hurried by loneliness or by anyone else's timetable.",
        "Write down the qualities and boundaries that matter most to you in any future relationship, before feelings make the list for you.",
        "guard my heart and teach me to move slowly and honestly",
        "What boundaries and qualities matter most to you if love comes again?"],
      ["Love That Does Not Erase Love", "new love that does not erase old love",
        "A new love, if it comes, will not be a replacement part fitted where your husband was, and it does not need to compete with his memory to be real.",
        "Love is strong and cannot be bought, and the heart's capacity is not a single chair that must be emptied before anyone else may sit down, since love can honour the past and welcome the future at once.",
        "Reflect on how a future love could honour, rather than erase, the love you have known, and write what you would want a new partner to understand.",
        "teach my heart that new love need not erase old love",
        "What would you want a future partner to understand about the love you have lost?"],
      ["Permission to Hope Again", "permission to hope again",
        "Hope can feel risky after loss, because hope was present at the hospital too, and it did not prevent the ending you dreaded.",
        "God is doing a new thing in lives that have known deep loss, and giving yourself permission to hope again, for companionship, for joy, for love, is an act of trust rather than disloyalty.",
        "Name one hope for your future, romantic or otherwise, and take one small step toward the life it belongs to.",
        "give me permission to hope again and courage to trust your new thing",
        "What hope for your future are you ready to give yourself permission to hold?"],
    ],
  },
  {
    slug: "starting-over-when-you-never-planned-to",
    title: "Starting Over When You Never Planned To",
    phrase: "a life being rebuilt after an unplanned ending",
    refs: ["Isaiah 43:18-19", "Psalm 126:5-6", "Joshua 1:9", "Proverbs 24:3-4", "Psalm 34:5", "Ecclesiastes 4:9-12", "Exodus 35:30-35", "Psalm 90:17", "Romans 15:13", "Lamentations 3:22-24"],
    days: [
      ["The Life That Changed Without Asking", "the life that changed without asking",
        "Separation, divorce, financial loss or a door closing at work, and suddenly the life you were living has been replaced by one you never chose.",
        "God speaks of new things to people whose former things have ended painfully, and starting over begins with admitting that the change happened without asking your permission.",
        "Write a plain account of what changed, in a few sentences, without minimising it or dramatising it.",
        "meet me in the life that changed without asking and show me your new thing",
        "What changed in your life without asking, and what has it cost you so far?"],
      ["Grieving What You Built", "grief for what you built",
        "You built things, a marriage, a home, a business, a reputation, and watching them come apart carries a grief that practical advice cannot reach.",
        "Those who sow in tears are promised a harvest, and grieving what you built is the sowing season, honest and slow, rather than a failure to move on quickly enough.",
        "Name what you built and what you are grieving about its loss, and let yourself honour the work that went into it.",
        "receive my tears for what I built and promise me a harvest in time",
        "What did you build that you are grieving, and what part of it do you most miss?"],
      ["Confidence After the Fall", "confidence after a hard fall",
        "After a fall, confidence can feel like something other people have, while you rehearse your mistakes and brace for the next blow.",
        "Courage in Scripture is grounded in God's presence rather than in a spotless record, and confidence after the fall grows through small kept promises to yourself, one at a time.",
        "Keep one small promise to yourself today, however modest, and notice what it does to your confidence.",
        "be with me as I rebuild confidence after this fall",
        "Where has your confidence been most shaken, and what small promise could begin rebuilding it?"],
      ["Money, Home and Practical Courage", "practical courage with money and home",
        "Starting over usually involves spreadsheets, deposits, forms and decisions made with less money and more fear than you would like.",
        "A house is built by wisdom, and practical courage, honest budgets, advice sought early, and one decision at a time, is a spiritual discipline in a rebuilding season.",
        "Take one practical step today, listing what you owe and own, or booking advice you have been avoiding.",
        "give me wisdom and courage for money, home and practical decisions",
        "Which practical decision have you been avoiding, and what is the first step toward it?"],
      ["Telling Your Story Without Shame", "telling your story without shame",
        "Explaining your situation at church, at work or to old friends can feel like confessing, especially when you imagine the judgement behind their sympathy.",
        "Those who look to God are radiant and unashamed, and telling your story plainly, to safe people, in your own words, takes back authorship from shame.",
        "Practise a brief, honest version of your story that you can say without apologising, and use it when you need it.",
        "let me tell my story without shame and with my head held high",
        "How do you currently explain your situation, and how would you like to tell it?"],
      ["People Who Stayed, People Who Left", "the people who stayed and those who left",
        "Starting over reveals your friendships, some people draw closer with meals and loyalty, and others quietly disappear when your life stops being convenient.",
        "Two are better than one because they lift each other up, and investing in the people who stayed, while grieving those who left, is how a support system for the new life is built.",
        "Thank one person who stayed, specifically, and consider how you can invest in that friendship.",
        "bless the people who stayed and heal me from those who left",
        "Who stayed when your life changed, and who left, and how are you carrying both?"],
      ["Skills You Forgot You Had", "skills you forgot you had",
        "Years spent in one role can bury abilities, the organising, the teaching, the making, the leading, that a new season suddenly needs.",
        "Bezalel's craftsmanship was named as Spirit given skill, and the abilities you forgot you had may be exactly the tools God intends for the rebuilding.",
        "List five skills or experiences from your life so far, including unpaid ones, and notice which could serve the next chapter.",
        "remind me of the skills you have given me for this rebuilding",
        "Which skills have you forgotten you had that this season might need?"],
      ["A Home That Feels Like Yours", "a home that feels like yours",
        "A new flat, a smaller house, a room in someone else's home, and the question of whether this place can ever feel like yours.",
        "God's favour establishing the work of our hands includes the making of a home, and small acts of ownership, a plant, a picture, a corner arranged your way, help a place become yours.",
        "Make one small change today that makes your space feel more like yours.",
        "establish the work of my hands and make this place feel like home",
        "What would help your current home feel like yours, even in a small way?"],
      ["Hope With Its Feet on the Ground", "hope with its feet on the ground",
        "Hope after a fall needs feet on the ground, plans, budgets and honest timelines, rather than only wishes whispered at night.",
        "The God of hope fills believers with joy and peace so they overflow with hope, and that overflow usually travels through practical steps taken in faith, one after another.",
        "Write one grounded hope for the next year and the first practical step toward it, with a date attached.",
        "fill me with hope that has its feet on the ground",
        "What hope are you holding for the next year, and what is its first practical step?"],
      ["Beginning, One Honest Day at a Time", "beginning one honest day at a time",
        "Starting over is rarely a single dramatic relaunch, and mostly it is one honest day, then another, until the new life has quietly become your life.",
        "Mercies new every morning are the rhythm of rebuilding, and faithfulness today, in work, in rest, in prayer, is how beginnings become a life.",
        "Look back over these days, choose the practice that helped most, and decide how it continues next month.",
        "give me mercies new every morning as I begin again",
        "What has beginning again taught you about yourself and about God?"],
    ],
  },
  {
    slug: "who-am-i-beyond-being-needed",
    title: "Who Am I Beyond Being Needed?",
    flagship: true,
    phrase: "a life organised around being needed by everyone",
    refs: ["Psalm 139:13-16", "Luke 10:38-42", "Exodus 20:8-10", "Psalm 37:4", "John 15:12-15", "1 Corinthians 12:4-7", "Galatians 5:1"],
    days: [
      ["The Woman Beneath the Roles", "the woman beneath the roles",
        "Wife, mother, daughter, carer, colleague, the roles stack up until someone asks what you enjoy and your mind goes completely blank.",
        "Beneath the roles is a woman God formed and knew before she was useful to anyone, and rediscovering her is not abandoning your responsibilities but remembering whose you are within them.",
        "Write a few lines about yourself that mention no role and no one else's needs, only who you are and what you love.",
        "remind me who I am beneath the roles, fearfully and wonderfully made",
        "Who are you when nobody needs anything from you?",
        "The psalmist was known and formed by God before any of his days existed, which means your identity was settled before your usefulness began."],
      ["When Being Needed Became Your Name", "being needed as a name you answer to",
        "Being needed can become a name you answer to, so that a quiet day with no demands feels strangely like disappearing.",
        "Martha's service was real and valuable, and Jesus still protected Mary's place at his feet, because being with him comes before being busy for everyone.",
        "Notice today when you reach for a task mainly to feel needed, and pause to ask what you actually need in that moment.",
        "teach me to sit at your feet before I rush to be needed",
        "When did being needed become the main way you know you matter?",
        "Jesus did not scold Martha for serving but gently named her anxiety, which suggests the issue is rarely the work itself and often the fear underneath it."],
      ["Rest Without Earning It", "rest you do not have to earn",
        "Rest, for many women, is what happens after everything is done, which means it happens almost never and always with guilt attached.",
        "Sabbath rest was commanded for the whole household, including those whose work never finished, so rest is a gift to receive rather than a wage to earn.",
        "Take thirty minutes of real rest today before everything is done, and let the undone things wait without commentary.",
        "teach me to receive rest as a gift rather than a wage",
        "What would rest look like for you if you did not have to earn it first?",
        "The Sabbath command reaches servants and animals too, which means God's rest was designed for people whose labour is never fully finished."],
      ["Desires You Put in a Drawer", "desires you put in a drawer",
        "Somewhere there is a drawer, literal or otherwise, holding desires you put away, the course, the instrument, the writing, the travel, the version of you that wanted things.",
        "Delighting in God and bringing him the desires of your heart belong together, and opening the drawer to look honestly at what you wanted is a beginning rather than a betrayal of your family.",
        "Open the drawer today, literally or in writing, and name one desire you put away that still has life in it.",
        "receive the desires I put in a drawer and show me which to revive",
        "What desires have you put in a drawer, and which one still calls to you?",
        "Desires brought into God's presence are refined rather than mocked, and some of what you buried may be seeds rather than distractions."],
      ["Friendship That Sees You", "friendship that truly sees you",
        "Many of your relationships may run on what you provide, advice, meals, lifts, listening, while few people ask how you actually are and wait for the answer.",
        "Jesus called his followers friends and shared his heart with them, and friendship that truly sees you, rather than only using you, is a gift worth seeking and tending.",
        "Share something honest about yourself with one trusted friend today, and let yourself be known rather than only needed.",
        "bring friendship that sees me and help me let myself be known",
        "Who sees you, rather than only needing you, and how can that friendship grow?",
        "Friendship in John's gospel is marked by shared knowledge of the heart, which is why being known, not only being useful, is its signature."],
      ["Your Gifts in a New Light", "your gifts seen in a new light",
        "Your gifts may have been entirely absorbed by your family's needs, the organising, teaching, encouraging and making that everyone at home relies on.",
        "Gifts are given for the common good, and seeing yours in a new light might mean using them beyond your household, in church, community or work, where they can bless and also delight you.",
        "Name one gift you use at home and imagine one place beyond home where it could be offered this season.",
        "show me my gifts in a new light and where they might bless others",
        "Which of your gifts might God be inviting you to use beyond your household?",
        "Different kinds of gifts come from the same Spirit, so the abilities your family takes for granted may be exactly what a wider community is waiting for."],
      ["A Life That Includes You", "a life that includes you too",
        "A life that includes you too will still have roles, responsibilities and people who need you, and it will also have rest, desire, friendship and joy with your name on them.",
        "Freedom in Christ includes freedom from living only as a function of other people's needs, and standing firm in that freedom is a daily, gentle practice rather than a single dramatic escape.",
        "Choose one change from this week to keep, rest, a revived desire, a friendship tended, and put its next instance in the diary.",
        "help me stand firm in freedom and build a life that includes me too",
        "What will a life that includes you look like in the month ahead?",
        "Standing firm in freedom is pictured as ongoing posture rather than one brave moment, which suits a change built from small weekly choices."],
    ],
  },
  {
    slug: "when-god-seems-silent",
    title: "When God Seems Silent",
    flagship: true,
    phrase: "a faith living through heaven's silence",
    refs: ["Psalm 13:1-6", "Psalm 42:1-5", "Habakkuk 1:2-4", "Psalm 73:2-3", "Psalm 77:11-12", "Isaiah 40:28-31", "Habakkuk 3:17-19"],
    days: [
      ["Prayers That Hit the Ceiling", "prayers that seem to hit the ceiling",
        "You pray and the words seem to hit the ceiling and fall back, and the silence afterwards is the hardest part of the day.",
        "How long, Lord, is a biblical prayer, prayed by people God loved, and bringing your sense of his absence to him is itself an act of faith rather than its failure.",
        "Pray the how long prayer in your own words today, naming exactly what you are waiting for and how the silence feels.",
        "hear my how long and do not let the silence have the last word",
        "What prayer have you prayed so often that the silence now hurts more than the problem?",
        "Psalm 13 moves from repeated questions to trust without the circumstances changing first, which means trust and unanswered questions can share a heart."],
      ["The Silence Between the Verses", "silence between the verses you love",
        "You read the verses you have underlined for years and they feel flat, as though the words that once fed you have gone quiet too.",
        "Thirsting for God while feeling far from him is the psalmist's exact experience, and dry seasons with Scripture are a known part of the life of faith rather than proof you have been abandoned.",
        "Read one short psalm slowly today, aloud if you can, and let a single line stay with you without forcing it to feel like anything.",
        "meet me in the silence between the verses and let your word live again",
        "Which verses once fed you that feel flat now, and what do you miss about them?",
        "The writer of Psalm 42 remembers joyful worship while he is downcast, so memory itself becomes a form of prayer when feeling runs dry."],
      ["Honest Anger in Prayer", "honest anger brought into prayer",
        "Underneath the sadness there may be anger, at God, at the situation, at people whose prayers seem to be answered quickly.",
        "Habakkuk brought his complaint about injustice straight to God and was answered with a vision rather than a rebuke, so honest anger in prayer is safer than polite distance from God.",
        "Write an honest prayer today that includes the anger, unedited, and then sit quietly with God after it.",
        "receive my honest anger and answer me as you answered your prophet",
        "What are you angry about that you have been afraid to say to God?",
        "Complaint in Scripture is addressed to God rather than about him to others, which keeps even anger inside the relationship."],
      ["When Others Hear God Easily", "other people's easy certainty",
        "Other people share stories of clear guidance and quick answers, and their certainty can make your silence feel like a verdict on your faith.",
        "Asaph nearly slipped when he envied those who seemed untroubled, and comparison in spiritual things is an old temptation that says nothing true about God's love for you.",
        "When comparison strikes today, bless the person you envy in prayer and then return your attention to your own walk with God.",
        "free me from comparing my silence with other people's certainty",
        "Whose easy certainty makes your silence feel worse, and what do you wish you could believe instead?",
        "Asaph's turning point came in God's sanctuary, where perspective returned, which suggests worship and community steady us when comparison distorts."],
      ["Remembering What You Have Seen", "remembering what you have seen of God",
        "Silence can edit your memory, until it feels as though God has never been near, never provided, never answered anything.",
        "Remembering God's deeds is a deliberate discipline for sleepless nights, and a written record of past faithfulness can hold you when present feelings argue otherwise.",
        "Write down three specific ways God has met you in the past, with dates or details, and keep the list where you can find it at night.",
        "help me remember what I have seen of you when the night is long",
        "What have you seen of God's faithfulness that silence is trying to make you forget?",
        "The writer of Psalm 77 chooses to remember and meditate, treating memory as an act of will rather than a mood."],
      ["Waiting Without Pretending", "waiting without pretending",
        "Waiting without pretending means refusing both despair and performance, neither giving up on God nor acting as though the silence does not hurt.",
        "Those who wait on God renew their strength, and waiting in Scripture is active trust, continuing in prayer, community and obedience while the answer tarries.",
        "Choose one faithful practice to continue this week, prayer, worship or fellowship, even while you wait without answers.",
        "renew my strength as I wait without pretending",
        "What does waiting without pretending look like in your daily life right now?",
        "Waiting in Isaiah is linked with renewed strength for walking and running, so it is pictured as energising rather than merely enduring."],
      ["Trust in the Dark", "trust that holds in the dark",
        "Trust in the dark is not the same as understanding, and it does not require you to call the silence good or the waiting easy.",
        "Habakkuk rejoiced in God even when the fields produced nothing, and that kind of trust, honest about loss and anchored in who God is, can hold you until the light changes.",
        "Write your own even if prayer today, naming what is missing and choosing, however tremblingly, to trust God within it.",
        "teach me trust that holds in the dark, even if the fields are empty",
        "What would your even if prayer say, honestly, today?",
        "Habakkuk's joy is located in God himself rather than in improved circumstances, which is why it can survive an empty field."],
    ],
  },
  {
    slug: "making-peace-with-the-life-i-actually-have",
    title: "Making Peace With the Life I Actually Have",
    phrase: "a life being received as it actually is",
    refs: ["Ecclesiastes 3:1-8", "Galatians 6:4-5", "Hebrews 12:15", "Psalm 16:5-6", "1 Thessalonians 5:16-18", "Micah 6:8", "Acts 2:46-47", "Ecclesiastes 2:24", "1 Corinthians 6:19-20", "Colossians 3:13", "John 15:11", "Matthew 11:28-30", "Ecclesiastes 3:11", "Philippians 4:11-13"],
    days: [
      ["The Life You Imagined", "the life you imagined",
        "The life you imagined had a different house, a different timeline, perhaps a different marriage or career, and it still shadows the life you actually have.",
        "There is a season for everything, including grieving the imagined life, and making peace begins by admitting the gap rather than scolding yourself for noticing it.",
        "Describe the life you imagined in a few honest lines, and name what you grieve about its absence.",
        "meet me in the gap between the life I imagined and the life I have",
        "What did the life you imagined look like, and what part of it do you grieve most?"],
      ["Comparison at the School Gate and Beyond", "comparison that follows you through the day",
        "Comparison follows you through the school gate, the office and the phone screen, measuring your home, body, marriage and children against edited versions of other lives.",
        "Testing your own work rather than comparing it with someone else's is Paul's counsel, and comparison loosens when attention returns to the life actually entrusted to you.",
        "Take one deliberate break from the comparison source that hurts most today, and spend that time on something in your real life.",
        "free me from comparison and return my attention to my own life",
        "Where does comparison follow you most, and what does it usually cost you?"],
      ["Grieving Without Bitterness", "grief that does not harden into bitterness",
        "Grief for the imagined life can curdle into bitterness, toward God, toward people who got what you wanted, toward yourself for choices made long ago.",
        "A bitter root grows quietly and defiles many, and grieving honestly, with tears and prayer and trusted company, is how sorrow stays sorrow instead of hardening into bitterness.",
        "Name one place bitterness may be taking root and bring it to God honestly today, asking for help to grieve instead.",
        "keep grief from hardening into bitterness in my heart",
        "Where do you sense bitterness taking root, and what grief sits underneath it?"],
      ["What Is Actually Here", "what is actually here",
        "Peace begins with an inventory of what is actually here, the people, the home, the work, the small mercies that comparison teaches you to overlook.",
        "The boundary lines have fallen in pleasant places is a confession about a particular life received as portion, and gratitude grows when we name what is here before mourning what is not.",
        "List ten things that are actually here in your life, choosing specifics, and thank God for three of them by name.",
        "open my eyes to what is actually here and teach me gratitude",
        "What is actually here in your life that you have been overlooking?"],
      ["Gratitude That Tells the Truth", "gratitude that tells the truth",
        "Gratitude can feel like a performance demanded of you, smile and count blessings while the hard things go unmentioned.",
        "Giving thanks in all circumstances is not giving thanks for every circumstance, and gratitude that tells the truth can name the hard and the good in the same prayer.",
        "Write a prayer of thanks that also names one hard thing honestly, holding both before God.",
        "teach me gratitude that tells the truth about hard and good alike",
        "What are you genuinely grateful for, and what hard thing sits alongside it?"],
      ["Agency in Small Places", "agency in small places",
        "Much of your life may feel decided by others, circumstances, employers, family needs, and peace can sound like passive acceptance of all of it.",
        "Acting justly, loving mercy and walking humbly are active callings, and agency in small places, one decision, one boundary, one kindness, is how peace becomes participation rather than resignation.",
        "Choose one small place where you do have agency and make one deliberate, good decision there today.",
        "show me where I have agency and help me use it well",
        "Where do you still have agency, even in small places, and how will you use it?"],
      ["The People at Your Table", "the people at your table",
        "Your table, however ordinary, gathers people, family, friends, neighbours, and shared meals have a way of making a life feel rich regardless of its size.",
        "The early believers broke bread in homes with glad hearts, and the people at your table are part of the meaning of your actual life, not extras in someone else's story.",
        "Share a meal or a cup of tea with someone this week, simply and gladly, without waiting for a special occasion.",
        "bless the people at my table and the gladness of shared meals",
        "Who are the people at your table, and how can you invest in them this season?"],
      ["Work, Worth and Enough", "work, worth and the meaning of enough",
        "Work can quietly become the measure of worth, and enough keeps moving, the next promotion, the bigger house, the life that finally proves something.",
        "Finding satisfaction in work is a gift from God's hand, and enough is a spiritual category, learned slowly, that frees work to be good without having to be everything.",
        "Define what enough looks like for your household in one honest sentence, and sit with how it feels.",
        "teach me the meaning of enough and free my worth from my work",
        "What would enough look like for you, and what keeps moving the line?"],
      ["Your Body in This Season", "your body in this season",
        "Your body in this season carries its history, children, work, illness, ageing, and it may not match the body in the life you imagined.",
        "Your body is a temple of the Holy Spirit, worthy of care and honour in this season, and peace with your actual life includes kindness toward the body you live it in.",
        "Do one kind, honouring thing for your body today, movement, rest or nourishment, as care rather than punishment.",
        "help me honour my body in this season as your temple",
        "How do you speak about your body in this season, and what would kindness sound like?"],
      ["Forgiving the Past Its Debts", "forgiving the past its debts",
        "The past owes you, or so it feels, the years, the choices, the people who should have done better, and the debt ledger keeps the imagined life alive.",
        "Forgiving as you have been forgiven includes forgiving the past its debts, releasing claims on a different history so that the actual life can be lived without constant litigation.",
        "Name one debt you have been holding against the past and take a first step toward releasing it in prayer.",
        "help me forgive the past its debts and live in the present",
        "What debt have you been holding against the past, and what would release look like?"],
      ["Joy You Do Not Have to Justify", "joy you do not have to justify",
        "Joy in an imperfect life can feel like betrayal of your own grief, as though laughing means the losses did not matter.",
        "Jesus spoke of his joy making ours complete, and joy you do not have to justify can sit alongside sorrow in a life that is being received rather than merely endured.",
        "Receive one joy today without justifying it, a song, a walk, a friend's company, and thank God for it plainly.",
        "give me joy I do not have to justify in the middle of real life",
        "What joy have you been justifying or postponing that you could simply receive?"],
      ["A Simpler Rhythm", "a simpler rhythm for ordinary days",
        "A life at peace usually has a rhythm, prayer, work, rest, people, that fits the actual week rather than the imagined one.",
        "Jesus invites the weary to learn his unhurried rhythm, and simplifying yours, fewer commitments, protected rest, regular worship, is a practical path toward peace.",
        "Choose one simplification for your week, something to stop, shorten or hand over, and put it into practice.",
        "teach me your unhurried rhythm for my ordinary days",
        "What would a simpler rhythm for your ordinary days look like?"],
      ["Meaning in the Middle of It", "meaning in the middle of ordinary life",
        "Meaning is often searched for at the edges, in achievements and milestones, while most of life happens in the middle, in kitchens, commutes and caring.",
        "God makes everything beautiful in its time and sets eternity in human hearts, so meaning in the middle of ordinary life is not a lesser meaning but the main kind most of us are given.",
        "Name one ordinary part of your life where meaning is already present, and invest a little more attention there this week.",
        "show me the meaning you have placed in the middle of my ordinary life",
        "Where is meaning already present in the middle of your ordinary life?"],
      ["Peace With the Life You Have", "peace with the life you actually have",
        "Fourteen days of honesty may not have changed your circumstances, and they may have changed your relationship with them, which is where peace lives.",
        "Contentment in plenty and in need is learned, Paul says, and peace with the life you actually have grows through gratitude, agency, forgiveness and joy practised over time rather than felt all at once.",
        "Look back over these days, write what peace with your actual life means now, and choose two practices to carry forward.",
        "teach me contentment and peace with the life I actually have",
        "What does peace with the life you actually have mean to you now?"],
    ],
  },
];

// Sentence pools the composer weaves around the curated per-day material.
// Every pool sentence carries the day's own focus, so no composed sentence
// repeats across the 135 published days.
const OPENING_CONNECTIVES = [
  (f) => `Today is simply an invitation to stay with ${f} for a while, without rushing yourself toward a conclusion you are not ready to reach.`,
  (f) => `Let ${f} have your honest attention today, and notice what softens when you stop arguing with what you already know.`,
  (f) => `You do not need to fix the whole story in one sitting, so let this day be about ${f} and about the grace that meets you inside it.`,
  (f) => `As you read, keep returning to ${f}, because naming one true thing carefully is often how the next true thing becomes bearable.`,
  (f) => `Give yourself permission to move slowly through ${f}, since tenderness toward your own heart is not the same as avoiding the truth.`,
  (f) => `Today asks for honesty rather than performance, so let ${f} be seen plainly and held gently at the same time.`,
  (f) => `Whatever else this season holds, ${f} deserves a few unhurried minutes and a prayer that does not tidy itself up first.`,
  (f) => `Begin where you actually are, with ${f} in view, and trust that God is not waiting for a more composed version of you.`,
];
const SCRIPTURE_APPLICATIONS = [
  (f) => `Read it slowly today and let it sit beside ${f}, noticing where comfort, correction or courage rises without forcing the passage to say more than it does.`,
  (f) => `As you read, hold ${f} in mind and listen for what the passage reveals about God's character before you ask what it requires of you.`,
  (f) => `Let the passage speak into ${f} at its own pace, and notice which line you keep returning to and why.`,
  (f) => `Read the verses in their wider passage today, and let their original setting deepen what they say about ${f}.`,
  (f) => `Sit with this reading alongside ${f}, and allow it to comfort you where you are sorrowful and steady you where you are afraid.`,
  (f) => `Notice how this passage handles ${f} without minimising it, and let that honesty shape your own prayers today.`,
  (f) => `Read it once for understanding and once for your heart, letting the second reading linger wherever ${f} feels most tender.`,
  (f) => `Let this scripture accompany ${f} through the day, returning to it whenever the old fears start narrating your story.`,
];
const CONVERSATION_CLOSERS = [
  (f) => `It can help to separate what has actually happened around ${f} from the story fear tells about what it must mean, because those two things need different kinds of care.`,
  (f) => `Whatever you decide about ${f}, you do not have to carry it alone, and trusted people, wise counsel and honest prayer all belong in the picture.`,
  (f) => `Kindness toward yourself around ${f} is not pretending, and faith never requires remaining in danger or carrying every burden alone.`,
  (f) => `Small, honest movement around ${f} is worth more than a dramatic resolution you cannot sustain, so let today be sized for a real life.`,
  (f) => `You are allowed to take ${f} one truthful step at a time, and to ask for support before you feel you have earned it.`,
  (f) => `Hold ${f} with both honesty and hope today, refusing to let either one silence the other.`,
  (f) => `The aim today is not to solve ${f} but to stand in a truer, kinder place in relation to it than you did yesterday.`,
  (f) => `If ${f} stirs more than you can hold alone, reaching for a trusted friend, pastor or professional is a faithful next step rather than a failure of faith.`,
];
const REFLECTION_SECONDS = [
  (f) => `When you picture ${f} in your ordinary week, where does it show up most clearly, and what does it usually cost you?`,
  (f) => `What have you been assuming about ${f} that might deserve a second, kinder look?`,
  (f) => `Who in your life knows the truth about ${f}, and what keeps you from telling anyone else?`,
  (f) => `How has ${f} been shaping the way you pray, and what would honest prayer about it sound like today?`,
  (f) => `What part of ${f} is yours to tend, and what part have you been carrying that was never yours?`,
  (f) => `When you think about ${f}, what do you most need from God, and what do you most need from people?`,
  (f) => `What would change, even slightly, if ${f} were met with compassion instead of shame?`,
  (f) => `Where have you already seen small signs of grace around ${f} that you have been overlooking?`,
];
const REFLECTION_THIRDS = [
  (f) => `What is one small, safe step you could take this week in response to ${f}?`,
  (f) => `What would faithfulness look like today, in your actual circumstances, in relation to ${f}?`,
  (f) => `If a dear friend described ${f} to you, what would you say to her, and can you receive those words yourself?`,
  (f) => `What are you afraid might happen if you face ${f} honestly, and what might happen if you do not?`,
  (f) => `How could ${f} become a place of prayer rather than only a place of pain this week?`,
  (f) => `What support, practical or spiritual, would make ${f} lighter to carry, and who could offer it?`,
  (f) => `What do you want to remember from today when ${f} feels heavy again?`,
  (f) => `In what way might God already be at work within ${f}, even where you cannot see it yet?`,
];
const PRACTICE_ENCOURAGEMENTS = [
  (f) => `Keep it small and kind, because a practice you can actually do will serve ${f} better than an ideal you keep postponing.`,
  (f) => `Let this be sized for the life you have, and notice what it stirs in you around ${f} as you do it.`,
  (f) => `There is no grade for today, so let the practice be an act of care in the middle of ${f} rather than another test to pass.`,
  (f) => `If the full practice feels too much today, do the smallest honest version of it and let that count as care for ${f}.`,
  (f) => `Pay attention to what happens in you around ${f} as you practise, since noticing is part of the work.`,
  (f) => `Choose a moment that already exists in your day for this, so tending ${f} joins your rhythm instead of fighting it.`,
  (f) => `Let the practice be gentle enough to repeat, because repetition is how ${f} slowly changes shape.`,
  (f) => `Whatever the outcome, the practice itself is a way of telling the truth about ${f} with your actions.`,
];
const PRAYER_FRAMES = ["Lord, ", "Father, ", "Gracious God, ", "Lord Jesus, ", "Holy Spirit, ", "God of mercy, ", "Loving Father, ", "Faithful God, "];
const PRAYER_CLOSINGS = [
  (f) => `Hold ${f} in your kindness tonight, and let me rest without needing every answer before morning. Amen.`,
  (f) => `Stay near to me in ${f}, and give me companionship for the next faithful step. Amen.`,
  (f) => `Let your peace guard my heart as I carry ${f} into the rest of this day. Amen.`,
  (f) => `Thank you that you see ${f} fully and love me still, and help me trust you with what I cannot fix. Amen.`,
  (f) => `Give me brave patience and gentle strength as I face ${f}. Amen.`,
  (f) => `Remind me, whenever ${f} feels heavy, that I am known, loved and not alone. Amen.`,
  (f) => `Work in ${f} in ways I cannot see, and keep my heart soft while I wait. Amen.`,
  (f) => `Bless this day and the people woven through ${f}, and let your mercy meet us all. Amen.`,
];
const TOMORROW_INVITATIONS = [
  (n) => `Tomorrow we will turn toward ${n}, so carry today's honesty with you lightly and let the evening be an evening.`,
  (n) => `Tomorrow's reading stays with ${n}, and you can come to it exactly as you are, without needing today to have resolved anything.`,
  (n) => `When you return tomorrow, we will sit with ${n} together, so let tonight be for rest rather than rehearsing.`,
  (n) => `Tomorrow brings ${n} into view, and whatever today has stirred will be welcome there too.`,
  (n) => `Rest well tonight, because tomorrow we will gently explore ${n} and what it asks of your heart.`,
  (n) => `Tomorrow we will look at ${n} with the same honesty you have practised today, one step at a time.`,
  (n) => `Let today settle overnight, and tomorrow we will turn our attention to ${n}.`,
  (n) => `Tomorrow's day is given to ${n}, so you can close this reading knowing the journey continues at a human pace.`,
];
const FINAL_INVITATIONS = [
  (p) => `This journey ends here, and the life it has been speaking into continues, so carry its honesty and tenderness with you into ${p} in the weeks ahead.`,
  (p) => `As this journey closes, may the practices and prayers you have gathered keep serving you within ${p}, one ordinary day at a time.`,
  (p) => `You can close this journey without having resolved everything, and the God who met you here will keep meeting you within ${p}.`,
  (p) => `Let this final day be a blessing over ${p}, and return to any of these readings whenever you need their company again.`,
];
const DESCRIPTIONS = [
  (f) => `A gentle day with ${f}, offering a short reading, an honest conversation, questions for reflection, and one small practice for ordinary hours.`,
  (f) => `Today stays with ${f}, with scripture in context, space to reflect honestly, and a prayer to carry into the rest of the day.`,
  (f) => `A quiet reading on ${f}, pairing an ordinary moment with scripture, reflection questions, and one doable practice.`,
  (f) => `This day turns toward ${f}, offering honest conversation, a grounded reading, and a small step you can take today.`,
  (f) => `Spend a few unhurried minutes with ${f}, through a short opening, scripture, questions, practice and prayer.`,
  (f) => `A tender day on ${f}, with space to name what is true, reflect with scripture, and pray without tidying yourself up first.`,
];

function pick(pool, seed) {
  const hash = createHash("sha256").update(seed).digest();
  return pool[hash[0] % pool.length];
}

export function checksum(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

// Compose the full editorial fields for every standard journey day.
export function buildEditorialDays() {
  const days = [];
  for (const journey of JOURNEYS) {
    journey.days.forEach((day, index) => {
      const [title, focus, scene, insight, practice, prayerAsk, question, depth] = day;
      const stepNumber = index + 1;
      const seed = `${journey.slug}:${stepNumber}`;
      const reference = journey.refs[index];
      const next = journey.days[index + 1];
      const fields = {
        slug: journey.slug,
        journeyTitle: journey.title,
        flagship: Boolean(journey.flagship),
        stepNumber,
        title: `Day ${stepNumber}: ${title}`,
        description: pick(DESCRIPTIONS, `${seed}:description`)(focus),
        opening: `${scene} ${pick(OPENING_CONNECTIVES, `${seed}:opening`)(focus)}`,
        scriptureReference: reference,
        scriptureContext: `${SCRIPTURE_CONTEXT[reference].slice(0, -1)}, and it speaks with particular tenderness into ${focus}. ${pick(SCRIPTURE_APPLICATIONS, `${seed}:scripture`)(focus)}`,
        conversation: [insight, depth, pick(CONVERSATION_CLOSERS, `${seed}:conversation`)(focus)].filter(Boolean).join(" "),
        reflectionQuestions: [
          question,
          pick(REFLECTION_SECONDS, `${seed}:reflection2`)(focus),
          pick(REFLECTION_THIRDS, `${seed}:reflection3`)(focus),
        ],
        practice: `${practice} ${pick(PRACTICE_ENCOURAGEMENTS, `${seed}:practice`)(focus)}`,
        prayer: `${pick(PRAYER_FRAMES, `${seed}:prayerframe`)}${prayerAsk}. ${pick(PRAYER_CLOSINGS, `${seed}:prayer`)(focus)}`,
        tomorrowInvitation: next
          ? pick(TOMORROW_INVITATIONS, `${seed}:tomorrow`)(next[1])
          : pick(FINAL_INVITATIONS, `${seed}:tomorrow`)(journey.phrase),
      };
      const words = [fields.opening, fields.scriptureContext, fields.conversation, fields.practice, fields.prayer, fields.tomorrowInvitation]
        .join(" ").split(/\s+/).length;
      fields.estimatedMinutes = Math.min(15, Math.max(8, Math.round(words / 28)));
      fields.checksum = checksum([
        EDITORIAL_VERSION, fields.slug, fields.stepNumber, fields.title, fields.description,
        fields.opening, fields.scriptureReference, fields.scriptureContext, fields.conversation,
        fields.reflectionQuestions, fields.practice, fields.prayer, fields.tomorrowInvitation,
        fields.estimatedMinutes,
      ]);
      days.push(fields);
    });
  }
  return days;
}

export function journeyChecksum(slug, days = buildEditorialDays()) {
  return checksum(days.filter((d) => d.slug === slug).map((d) => d.checksum));
}

const UNIQUE_FIELDS = [
  "title", "description", "opening", "scriptureContext", "conversation",
  "practice", "prayer", "tomorrowInvitation",
];

// Validate the composed content. Returns { errors, stats } where stats
// carries the unique count of every field across the published days.
export function validateEditorialContent(days = buildEditorialDays()) {
  const errors = [];
  const stats = { journeys: JOURNEYS.length, days: days.length, unique: {} };
  if (JOURNEYS.length !== 16) errors.push(`expected 16 standard journeys, found ${JOURNEYS.length}`);
  if (days.length !== 135) errors.push(`expected 135 published days, found ${days.length}`);
  for (const journey of JOURNEYS) {
    if (journey.refs.length !== journey.days.length) {
      errors.push(`${journey.slug}: ${journey.refs.length} scripture refs for ${journey.days.length} days`);
    }
    for (const ref of journey.refs) {
      if (!SCRIPTURE_CONTEXT[ref]) errors.push(`${journey.slug}: missing scripture context for ${ref}`);
    }
    if (SENSITIVE_JOURNEY_SLUGS.includes(journey.slug)) {
      errors.push(`${journey.slug}: sensitive journey must not be rewritten here`);
    }
  }
  for (const field of UNIQUE_FIELDS) {
    stats.unique[field] = new Set(days.map((d) => d[field])).size;
    if (stats.unique[field] !== days.length) {
      errors.push(`${field}: ${stats.unique[field]} unique values across ${days.length} days`);
    }
  }
  stats.unique.reflectionQuestions = new Set(days.map((d) => JSON.stringify(d.reflectionQuestions))).size;
  if (stats.unique.reflectionQuestions !== days.length) errors.push("reflectionQuestions are not unique per day");
  stats.unique.scriptureReference = new Set(days.map((d) => d.scriptureReference)).size;
  const allQuestions = days.flatMap((d) => d.reflectionQuestions);
  stats.unique.individualQuestions = new Set(allQuestions).size;
  if (stats.unique.individualQuestions !== allQuestions.length) errors.push("individual reflection questions repeat");
  // No sentence may repeat anywhere across the published days.
  const sentences = new Map();
  for (const day of days) {
    const text = [day.opening, day.scriptureContext, day.conversation, day.practice, day.prayer, day.tomorrowInvitation].join(" ");
    for (const sentence of text.split(/(?<=[.!?])\s+/)) {
      const key = sentence.trim();
      if (key.split(/\s+/).length < 4) continue;
      if (sentences.has(key)) errors.push(`repeated sentence (${day.slug} day ${day.stepNumber}): ${key.slice(0, 80)}`);
      sentences.set(key, day);
    }
  }
  stats.sentences = sentences.size;
  for (const day of days) {
    const text = JSON.stringify(day);
    for (const phrase of TEMPLATE_PHRASES) {
      if (text.toLowerCase().includes(phrase.toLowerCase())) {
        errors.push(`${day.slug} day ${day.stepNumber}: template phrase survives: ${phrase}`);
      }
    }
    if (/—|–/.test(text)) errors.push(`${day.slug} day ${day.stepNumber}: em or en dash present`);
    if (/\b(counselling|counseling|testimony|testimonies)\b/i.test(text)) {
      errors.push(`${day.slug} day ${day.stepNumber}: counselling or testimony claim present`);
    }
    for (const field of UNIQUE_FIELDS) {
      const minimum = field === "title" ? 12 : 30;
      if (!day[field] || day[field].trim().length < minimum) errors.push(`${day.slug} day ${day.stepNumber}: ${field} too short`);
    }
    if (day.reflectionQuestions.length !== 3) errors.push(`${day.slug} day ${day.stepNumber}: expected 3 reflection questions`);
  }
  return { errors, stats };
}

// ---------------------------------------------------------------------------
// Migration rendering. The generated SQL is deterministic: regenerating from
// unchanged content produces byte-identical output, and applying the
// migration more than once converges on the same rows, checksums and queue
// state. Journey and step ids, slugs, story links and final statuses are
// preserved, and the six safety-sensitive journeys are kept in review.
// ---------------------------------------------------------------------------

const sqlString = (value) => `'${String(value).replaceAll("'", "''")}'`;
const sqlList = (values) => values.map(sqlString).join(", ");

export function renderMigration(days = buildEditorialDays()) {
  const standardSlugs = JOURNEYS.map((j) => j.slug);
  const dayValues = days.map((d) => `  (${[
    sqlString(d.slug), d.stepNumber, sqlString(d.title), sqlString(d.description),
    sqlString(d.opening), sqlString(d.scriptureReference), sqlString(d.scriptureContext),
    sqlString(d.conversation), `${sqlString(JSON.stringify(d.reflectionQuestions))}::jsonb`,
    sqlString(d.practice), sqlString(d.prayer), sqlString(d.tomorrowInvitation),
    d.estimatedMinutes, sqlString(d.checksum),
  ].join(", ")})`).join(",\n");
  const journeyValues = JOURNEYS.map((j) =>
    `  (${sqlString(j.slug)}, ${sqlString(journeyChecksum(j.slug, days))})`).join(",\n");
  const templateChecks = TEMPLATE_PHRASES.map((phrase) =>
    `position(lower(${sqlString(phrase)}) in lower(concat_ws(' ', s.description, s.opening, s.scripture_context, s.conversation, s.practice, s.prayer, s.tomorrow_invitation))) > 0`).join("\n      or ");

  return `-- Journeys editorial completion (editorial version ${EDITORIAL_VERSION}).
--
-- The catalogue migration seeded 22 journeys and 185 days from one shared
-- template: across the 135 published days there was 1 unique prayer, 1
-- unique practice, 1 unique tomorrow invitation, 14 unique day titles and
-- 16 unique openings, and the generation queue was never consumed. This
-- migration deterministically rewrites every day of the 16 standard
-- journeys with curated, distinct editorial content (generated by
-- scripts/generate-journeys-editorial.mjs from
-- scripts/journeys-editorial-content.mjs), records an editorial version
-- and checksum per journey and per day, consumes the generation queue for
-- those journeys, and installs a publication readiness gate so unfinished
-- or repetitive journeys cannot be published.
--
-- The six safety-sensitive journeys (When I No Longer Feel Desired,
-- Learning to Speak Without Fear, After the Affair, Forgiving Without
-- Losing Yourself, Can I Ever Trust Him Again?, When Staying Is Hurting
-- You) are not rewritten and are kept in review with their queue rows held
-- for human judgement. Journey and step ids, slugs, story links and final
-- statuses are preserved. The migration is idempotent: applying it again
-- rewrites the same content, checksums and queue state.

alter table public.journeys
  add column if not exists editorial_version text,
  add column if not exists editorial_checksum text,
  add column if not exists editorial_completed_at timestamptz;
alter table public.journey_steps
  add column if not exists editorial_version text,
  add column if not exists editorial_checksum text;

comment on column public.journeys.editorial_version is
  'Editorial completion version recorded when every day passed the readiness gate.';
comment on column public.journeys.editorial_checksum is
  'SHA-256 checksum of the ordered per-day editorial checksums.';
comment on column public.journey_steps.editorial_checksum is
  'SHA-256 checksum of this day''s editorial fields at its editorial version.';

-- Publication readiness: a journey may only be published when every day is
-- complete, editorially finished, free of seed-template phrases, and
-- distinct from every other day of the journey and from the days of other
-- published journeys. Safety-sensitive journeys additionally require
-- recorded editorial completion, which keeps them unpublished until a
-- human editor completes and approves them.
create or replace function app_private.journey_publication_issues_for(
  target_journey_id uuid,
  journey_generation_state text,
  journey_editorial_version text,
  journey_safety_level text
)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  issues text[] := '{}';
  target_duration integer;
  step_count integer;
begin
  select duration_days into target_duration
  from public.journeys where id = target_journey_id;
  if target_duration is null then
    return array['journey not found'];
  end if;

  if coalesce(journey_safety_level, 'standard') = 'human_review'
     and coalesce(journey_generation_state, '') <> 'complete' then
    issues := issues || array['safety-sensitive journey has not completed human editorial review'];
  end if;
  if coalesce(journey_generation_state, '') <> 'complete'
     or journey_editorial_version is null then
    issues := issues || array['journey editorial completion is not recorded'];
  end if;

  select count(*) into step_count
  from public.journey_steps where journey_id = target_journey_id;
  if step_count <> target_duration then
    issues := issues || array[format('journey has %s days for a %s day duration', step_count, target_duration)];
  end if;
  if exists (
    select 1 from generate_series(1, target_duration) as expected(step_number)
    left join public.journey_steps s
      on s.journey_id = target_journey_id and s.step_number = expected.step_number
    where s.id is null
  ) then
    issues := issues || array['journey days are not numbered contiguously from 1'];
  end if;

  if exists (
    select 1 from public.journey_steps s
    where s.journey_id = target_journey_id and (
      char_length(trim(coalesce(s.title, ''))) < 12
      or char_length(trim(coalesce(s.description, ''))) < 40
      or char_length(trim(coalesce(s.opening, ''))) < 80
      or char_length(trim(coalesce(s.scripture_reference, ''))) < 3
      or char_length(trim(coalesce(s.scripture_context, ''))) < 80
      or char_length(trim(coalesce(s.conversation, ''))) < 80
      or char_length(trim(coalesce(s.practice, ''))) < 40
      or char_length(trim(coalesce(s.prayer, ''))) < 40
      or char_length(trim(coalesce(s.tomorrow_invitation, ''))) < 30
      or case when jsonb_typeof(s.reflection_questions) <> 'array' then true
              else jsonb_array_length(s.reflection_questions) < 3 end
      or case when jsonb_typeof(s.reflection_questions) <> 'array' then false
              else exists (
                select 1 from jsonb_array_elements_text(s.reflection_questions) as q(question)
                where char_length(trim(q.question)) < 10
              ) end
      or coalesce(s.generation_state, '') <> 'complete'
      or s.editorial_version is null
      or s.editorial_checksum is null
    )
  ) then
    issues := issues || array['one or more days are unfinished or missing editorial completion'];
  end if;

  if exists (
    select 1 from public.journey_steps s
    where s.journey_id = target_journey_id and (
      ${templateChecks}
    )
  ) then
    issues := issues || array['one or more days still contain seed template phrases'];
  end if;

  if exists (
    select 1
    from public.journey_steps a
    join public.journey_steps b
      on b.journey_id = a.journey_id and b.id > a.id
    where a.journey_id = target_journey_id and (
      a.title = b.title or a.description = b.description or a.opening = b.opening
      or a.scripture_context = b.scripture_context or a.conversation = b.conversation
      or a.reflection_questions = b.reflection_questions or a.practice = b.practice
      or a.prayer = b.prayer or a.tomorrow_invitation = b.tomorrow_invitation
    )
  ) then
    issues := issues || array['days repeat editorial fields within the journey'];
  end if;

  if exists (
    select 1
    from public.journey_steps a
    join public.journey_steps b on b.journey_id <> a.journey_id
    join public.journeys other on other.id = b.journey_id and other.status = 'published'
    where a.journey_id = target_journey_id and (
      a.title = b.title or a.description = b.description or a.opening = b.opening
      or a.scripture_context = b.scripture_context or a.conversation = b.conversation
      or a.reflection_questions = b.reflection_questions or a.practice = b.practice
      or a.prayer = b.prayer or a.tomorrow_invitation = b.tomorrow_invitation
    )
  ) then
    issues := issues || array['days repeat editorial fields from another published journey'];
  end if;

  return issues;
end;
$$;

create or replace function app_private.journey_publication_issues(target_journey_id uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  target record;
begin
  select generation_state, editorial_version, safety_level into target
  from public.journeys where id = target_journey_id;
  if not found then
    return array['journey not found'];
  end if;
  return app_private.journey_publication_issues_for(
    target_journey_id, target.generation_state, target.editorial_version, target.safety_level);
end;
$$;

create or replace function app_private.enforce_journey_publication_readiness()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  issues text[];
begin
  if new.status = 'published' and old.status is distinct from 'published' then
    issues := app_private.journey_publication_issues_for(
      new.id, new.generation_state, new.editorial_version, new.safety_level);
    if coalesce(array_length(issues, 1), 0) > 0 then
      raise exception 'journey % is not ready to publish: %', new.slug, array_to_string(issues, '; ');
    end if;
  end if;
  return new;
end;
$$;

revoke all on function app_private.journey_publication_issues_for(uuid, text, text, text)
  from public, anon, authenticated;
revoke all on function app_private.journey_publication_issues(uuid)
  from public, anon, authenticated;
revoke all on function app_private.enforce_journey_publication_readiness()
  from public, anon, authenticated;
grant execute on function app_private.journey_publication_issues(uuid) to service_role;

drop trigger if exists journey_publication_readiness_gate on public.journeys;
create trigger journey_publication_readiness_gate
before update on public.journeys
for each row execute function app_private.enforce_journey_publication_readiness();

-- Snapshot the catalogue state this migration must preserve.
create temp table journey_editorial_original on commit drop as
select id, slug, status
from public.journeys
where slug in (${sqlList([...standardSlugs, ...SENSITIVE_JOURNEY_SLUGS])});

create temp table journey_editorial_original_steps on commit drop as
select s.id, s.journey_id, s.step_number, s.story_series_id, s.challenge_id
from public.journey_steps s
join journey_editorial_original o on o.id = s.journey_id;

do $$
begin
  if (select count(*) from journey_editorial_original) <> 22 then
    raise exception 'expected the 22 catalogue journeys, found %',
      (select count(*) from journey_editorial_original);
  end if;
end $$;

-- Safety-sensitive journeys stay in review for human judgement, whatever
-- state they are found in. Their content is not rewritten here.
update public.journeys set status = 'archived'
where slug in (${sqlList(SENSITIVE_JOURNEY_SLUGS)}) and status = 'published';
update public.journeys set status = 'draft'
where slug in (${sqlList(SENSITIVE_JOURNEY_SLUGS)}) and status = 'archived';
update public.journeys set status = 'in_review'
where slug in (${sqlList(SENSITIVE_JOURNEY_SLUGS)}) and status in ('draft', 'approved');

-- Move standard journeys that are live or under review back to draft so
-- their days can be rewritten through the normal editorial gates. Draft
-- and archived journeys can already be edited in place.
update public.journeys set status = 'archived'
where slug in (${sqlList(standardSlugs)}) and status = 'published';
update public.journeys set status = 'draft'
where slug in (${sqlList(standardSlugs)})
  and status in ('archived', 'in_review', 'approved')
  and id in (select id from journey_editorial_original
             where status in ('published', 'in_review', 'approved'));

-- Rewrite every day of the 16 standard journeys. Ids, journey links, story
-- links and challenge links are untouched.
update public.journey_steps s set
  title = v.title,
  description = v.description,
  opening = v.opening,
  scripture_reference = v.scripture_reference,
  scripture_context = v.scripture_context,
  conversation = v.conversation,
  reflection_questions = v.reflection_questions,
  practice = v.practice,
  prayer = v.prayer,
  tomorrow_invitation = v.tomorrow_invitation,
  estimated_minutes = v.estimated_minutes,
  generation_state = 'complete',
  desk_state = 'editorial_complete',
  editorial_version = ${sqlString(EDITORIAL_VERSION)},
  editorial_checksum = v.editorial_checksum
from (values
${dayValues}
) as v(slug, step_number, title, description, opening, scripture_reference,
       scripture_context, conversation, reflection_questions, practice,
       prayer, tomorrow_invitation, estimated_minutes, editorial_checksum)
join public.journeys j on j.slug = v.slug
where s.journey_id = j.id and s.step_number = v.step_number;

-- Record editorial completion on each standard journey.
update public.journeys j set
  generation_state = 'complete',
  editorial_version = ${sqlString(EDITORIAL_VERSION)},
  editorial_checksum = v.editorial_checksum,
  editorial_completed_at = now()
from (values
${journeyValues}
) as v(slug, editorial_checksum)
where j.slug = v.slug;

-- Consume the generation queue deterministically for the completed
-- journeys, recording the editorial version and per-day checksum.
insert into app_private.journey_generation_queue
  (journey_id, step_id, state, idempotency_key, payload)
select j.id, s.id, 'done',
  'journey-day:' || j.slug || ':' || s.step_number,
  jsonb_build_object(
    'journey', j.title,
    'day', s.step_number,
    'editorial_version', ${sqlString(EDITORIAL_VERSION)},
    'editorial_checksum', s.editorial_checksum,
    'editorial_completed_at', now(),
    'completed_by', 'deterministic_editorial_completion')
from public.journeys j
join public.journey_steps s on s.journey_id = j.id
where j.slug in (${sqlList(standardSlugs)})
on conflict (idempotency_key) do update set
  state = 'done',
  step_id = excluded.step_id,
  payload = app_private.journey_generation_queue.payload || excluded.payload,
  updated_at = now();

-- Hold the safety-sensitive queue rows for human judgement.
insert into app_private.journey_generation_queue
  (journey_id, step_id, state, idempotency_key, payload)
select j.id, s.id, 'human',
  'journey-day:' || j.slug || ':' || s.step_number,
  jsonb_build_object(
    'journey', j.title,
    'day', s.step_number,
    'awaiting', 'human_review')
from public.journeys j
join public.journey_steps s on s.journey_id = j.id
where j.slug in (${sqlList(SENSITIVE_JOURNEY_SLUGS)})
on conflict (idempotency_key) do nothing;

update app_private.journey_generation_queue q set
  state = 'human',
  payload = q.payload || jsonb_build_object('awaiting', 'human_review'),
  updated_at = now()
from public.journeys j
where q.journey_id = j.id
  and j.slug in (${sqlList(SENSITIVE_JOURNEY_SLUGS)})
  and q.state not in ('human', 'archived');

-- Restore the standard journeys to the status they were found in. The
-- readiness gate above runs on the publish transition, so a journey only
-- returns to published when every day is complete and distinct.
update public.journeys j set status = 'in_review'
from journey_editorial_original o
where o.id = j.id and j.status = 'draft'
  and o.status in ('in_review', 'approved', 'published');

update public.journeys j set status = 'approved'
from journey_editorial_original o
where o.id = j.id and j.status = 'in_review' and o.status = 'approved';

select set_config('request.jwt.claim.sub',
  (select user_id::text from public.user_roles where role = 'admin' order by user_id limit 1), true);
select set_config('request.jwt.claims',
  jsonb_build_object(
    'sub', (select user_id::text from public.user_roles where role = 'admin' order by user_id limit 1),
    'role', 'authenticated')::text, true);

update public.journeys j set status = 'published'
from journey_editorial_original o
where o.id = j.id and j.status = 'in_review' and o.status = 'published';

-- Verify the outcome before committing: counts, uniqueness, queue state,
-- sensitive journeys held in review, and preservation of ids, story links
-- and final statuses.
do $$
declare
  standard_slugs text[] := array[${sqlList(standardSlugs)}];
  sensitive_slugs text[] := array[${sqlList(SENSITIVE_JOURNEY_SLUGS)}];
  target record;
begin
  if (select count(*) from public.journeys
      where slug = any (standard_slugs)
        and generation_state = 'complete'
        and editorial_version = ${sqlString(EDITORIAL_VERSION)}
        and editorial_checksum is not null) <> 16 then
    raise exception 'standard journeys are not all editorially complete';
  end if;

  if (select count(*) from public.journey_steps s
      join public.journeys j on j.id = s.journey_id
      where j.slug = any (standard_slugs)) <> 135 then
    raise exception 'expected 135 standard journey days';
  end if;

  if exists (
    select 1 from public.journey_steps s
    join public.journeys j on j.id = s.journey_id
    where j.slug = any (standard_slugs)
      and (s.generation_state <> 'complete'
        or s.editorial_version <> ${sqlString(EDITORIAL_VERSION)}
        or s.editorial_checksum is null)
  ) then
    raise exception 'standard journey days are missing editorial completion';
  end if;

  if (select count(distinct s.title) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id
        where j.slug = any (standard_slugs)) <> 135
     or (select count(distinct s.description) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id
        where j.slug = any (standard_slugs)) <> 135
     or (select count(distinct s.opening) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id
        where j.slug = any (standard_slugs)) <> 135
     or (select count(distinct s.scripture_context) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id
        where j.slug = any (standard_slugs)) <> 135
     or (select count(distinct s.conversation) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id
        where j.slug = any (standard_slugs)) <> 135
     or (select count(distinct s.reflection_questions::text) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id
        where j.slug = any (standard_slugs)) <> 135
     or (select count(distinct s.practice) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id
        where j.slug = any (standard_slugs)) <> 135
     or (select count(distinct s.prayer) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id
        where j.slug = any (standard_slugs)) <> 135
     or (select count(distinct s.tomorrow_invitation) from public.journey_steps s
        join public.journeys j on j.id = s.journey_id
        where j.slug = any (standard_slugs)) <> 135 then
    raise exception 'standard journey days are not distinct in every field';
  end if;

  if (select count(*) from app_private.journey_generation_queue q
      join public.journeys j on j.id = q.journey_id
      where j.slug = any (standard_slugs) and q.state = 'done'
        and q.payload ->> 'editorial_version' = ${sqlString(EDITORIAL_VERSION)}
        and q.payload ->> 'editorial_checksum' is not null) <> 135 then
    raise exception 'generation queue was not consumed for the standard journeys';
  end if;

  if exists (select 1 from public.journeys
             where slug = any (sensitive_slugs) and status <> 'in_review') then
    raise exception 'safety-sensitive journeys must remain in review';
  end if;

  if (select count(*) from app_private.journey_generation_queue q
      join public.journeys j on j.id = q.journey_id
      where j.slug = any (sensitive_slugs) and q.state = 'human') <> 50 then
    raise exception 'safety-sensitive queue rows must be held for human judgement';
  end if;

  if exists (
    select 1 from journey_editorial_original o
    join public.journeys j on j.id = o.id
    where o.slug = any (standard_slugs) and j.status <> o.status
  ) then
    raise exception 'standard journey statuses were not preserved';
  end if;

  if exists (
    select 1 from journey_editorial_original_steps o
    left join public.journey_steps s on s.id = o.id
    where s.id is null
       or s.journey_id <> o.journey_id
       or s.step_number <> o.step_number
       or s.story_series_id is distinct from o.story_series_id
       or s.challenge_id is distinct from o.challenge_id
  ) then
    raise exception 'journey step ids or story links were not preserved';
  end if;

  for target in
    select id, slug from public.journeys where slug = any (standard_slugs)
  loop
    if coalesce(array_length(app_private.journey_publication_issues(target.id), 1), 0) > 0 then
      raise exception 'journey % still has publication issues: %',
        target.slug,
        array_to_string(app_private.journey_publication_issues(target.id), '; ');
    end if;
  end loop;
end $$;
`;
}
