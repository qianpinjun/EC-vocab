// Instant Bizarre Memory Story Studio (Von Restorff Bizarreness Effect)
// - 5 genuinely distinct surreal worlds (completely different casts, props, places & twists!)
// - 157 Grade-8-friendly easy-English bizarre word beats (ONLY target EC words are tough)
// - ZERO 350MB model downloads — instant 0ms remixing!

(function () {
    const STORY_THEMES = [
    {
        "id": "alien_cafeteria",
        "label": "👽 外星食堂大暴走 (Alien Cafeteria)",
        "title": "Midnight in the Alien Cafeteria · 午夜外星食堂大暴走",
        "intro_en": "At midnight, our school cafeteria turned into a spaceship run by a three-eyed octopus chef who only cooks glowing purple noodles.",
        "intro_cn": "午夜十二点，学校食堂突然变成了一艘宇宙飞船，掌勺的是一只只会煮发光紫面条的三眼章鱼大厨。",
        "ending_en": "Right before sunrise, the cafeteria floated back onto the playground, leaving only one floating meatball and a smell of space cheese.",
        "ending_cn": "天亮前夕，食堂稳稳落回操场，只留下一颗漂浮在空中的肉丸和满屋子宇宙芝士的怪味。",
        "actors": [
            [
                "the three-eyed octopus chef",
                "三眼章鱼大厨"
            ],
            [
                "the glowing purple noodle robot",
                "发光紫面条机器人"
            ],
            [
                "a tiny green alien in a giant apron",
                "穿着超大围裙的小绿外星人"
            ]
        ],
        "sidekicks": [
            [
                "a talking soup spoon",
                "一把会说话的汤勺"
            ],
            [
                "a flying meatball with sunglasses",
                "一颗戴墨镜的飞行肉丸"
            ],
            [
                "an angry jellyfish dishwasher",
                "一只暴躁的水母洗碗工"
            ]
        ],
        "props": [
            [
                "glowing purple noodles",
                "发光紫面条"
            ],
            [
                "a bucket of bouncy space jelly",
                "一桶会弹跳的太空果冻"
            ],
            [
                "a singing laser microwave",
                "一台会唱歌的激光微波炉"
            ]
        ],
        "places": [
            [
                "the upside-down lunch room",
                "倒挂着的宇宙食堂"
            ],
            [
                "the giant soup spaceship",
                "巨型汤锅飞船"
            ],
            [
                "the zero-gravity snack bar",
                "失重零食吧台"
            ]
        ],
        "connectors": [
            [
                "Suddenly, a giant spoon rang a bell and ",
                "突然，一把巨型汤勺敲响了警铃，"
            ],
            [
                "Out of nowhere, purple smoke popped out and ",
                "莫名其妙地，一阵紫烟冒了出来，"
            ],
            [
                "Before anyone could blink, the floor turned into jelly and ",
                "大家还没来得及眨眼，地板就变成了果冻，"
            ],
            [
                "Just then, a flying meatball zoomed past my ear and ",
                "就在这时，一颗飞行肉丸擦着我耳朵飞过，"
            ],
            [
                "Next, the laser microwave burped loudly and ",
                "紧接着，激光微波炉大声打了个嗝，"
            ],
            [
                "Two seconds later, gravity flipped upside down and ",
                "两秒钟后，重力突然上下颠倒，"
            ]
        ]
    },
    {
        "id": "pigeon_principal",
        "label": "🐦 鸽子校长统治校园 (Pigeon Principal)",
        "title": "The Day Principal Pigeon Took Over · 鸽子校长统治校园日",
        "intro_en": "On Monday morning, a huge pigeon wearing tiny gold glasses flew into the office, banned all math tests, and became our new principal.",
        "intro_cn": "周一早上，一只戴着迷你金丝眼镜的巨型鸽子飞进办公室，取消了所有数学考试，自己当上了新校长。",
        "ending_en": "By Friday afternoon, Principal Pigeon flew away on a skateboard, paying every student three shiny bottle caps and a bag of cheese puffs.",
        "ending_cn": "周五下午，鸽子校长踩着滑板飞走了，临走前给每位同学发了三个亮闪闪的瓶盖和一袋芝士球。",
        "actors": [
            [
                "Principal Pigeon in gold glasses",
                "戴金丝眼镜的鸽子校长"
            ],
            [
                "a giant duck wearing a red tie",
                "系着红领带的巨型大鸭子"
            ],
            [
                "the bossy hamster vice-principal",
                "霸道的仓鼠副校长"
            ]
        ],
        "sidekicks": [
            [
                "a squad of skateboard squirrels",
                "一队踩滑板的松鼠保安"
            ],
            [
                "a loud parrot hall monitor",
                "一只大嗓门鹦鹉值日生"
            ],
            [
                "a sleepy turtle gym teacher",
                "一只爱打瞌睡的乌龟体育老师"
            ]
        ],
        "props": [
            [
                "a mountain of golden cheese puffs",
                "一座黄金芝士球小山"
            ],
            [
                "a bag of shiny bottle caps",
                "一袋亮晶晶的瓶盖"
            ],
            [
                "a giant squeaky rubber chicken",
                "一只巨型惨叫鸡"
            ]
        ],
        "places": [
            [
                "the rooftop bell tower",
                "学校屋顶的钟楼"
            ],
            [
                "the feather-covered classroom",
                "满地羽毛的教室"
            ],
            [
                "the crazy pigeon playground",
                "疯狂鸽子操场"
            ]
        ],
        "connectors": [
            [
                "Suddenly, ten pigeons clapped their wings and ",
                "突然，十只鸽子齐刷刷拍起翅膀，"
            ],
            [
                "Right then, a squirrel zoomed by on a skateboard and ",
                "就在这时，一只松鼠踩着滑板呼啸而过，"
            ],
            [
                "Without warning, the school bell started quacking like a duck and ",
                "毫无预警地，上课铃突然像鸭子一样嘎嘎叫了起来，"
            ],
            [
                "Next, feathers rained from the ceiling and ",
                "紧接着，天花板上下起了羽毛雨，"
            ],
            [
                "Out of nowhere, a parrot grabbed the microphone and ",
                "不知从哪儿飞来一只鹦鹉抢走了麦克风，"
            ],
            [
                "Before we could laugh, the chalkboard started dancing and ",
                "我们还没笑出声，黑板自己跳起了舞，"
            ]
        ]
    },
    {
        "id": "vending_warp",
        "label": "🌀 穿越自动贩卖机 (Time-Warp Vending Machine)",
        "title": "Trapped Inside Vending Machine B-7 · 穿越神奇贩卖机 B-7",
        "intro_en": "When I pressed button B-7 on the rusty hallway vending machine, it sucked me into a crazy upside-down world where homework chases kids.",
        "intro_cn": "当我按下走廊里那台生锈贩卖机的 B-7 按钮时，它一口把我吸进了颠倒世界——在这里，作业本会满大街追着学生跑！",
        "ending_en": "Finally, the magic machine spat me back into the school hallway with two cold sodas and a talking eraser stuck to my shoe.",
        "ending_cn": "最后，魔法贩卖机噗地一声把我吐回学校走廊，我手里多了两罐冰汽水，鞋底还粘着一块会说话的橡皮擦。",
        "actors": [
            [
                "a giant talking frog in pajamas",
                "穿睡衣的巨型会说话青蛙"
            ],
            [
                "a runaway math textbook with legs",
                "长着两条腿逃跑的数学课本"
            ],
            [
                "a wizard living inside a soda can",
                "住在汽水罐里的魔法师"
            ]
        ],
        "sidekicks": [
            [
                "a nervous walking backpack",
                "一个紧张兮兮的会走路书包"
            ],
            [
                "a dancing pencil with a tiny hat",
                "一支戴小帽子的跳舞铅笔"
            ],
            [
                "a grumpy talking alarm clock",
                "一只暴躁的会说话闹钟"
            ]
        ],
        "props": [
            [
                "a fizzy rainbow soda bottle",
                "一瓶冒泡泡的彩虹汽水"
            ],
            [
                "a stack of flying homework sheets",
                "一摞会飞的作业纸"
            ],
            [
                "a giant glowing rubber eraser",
                "一块巨型发光橡皮擦"
            ]
        ],
        "places": [
            [
                "the backwards hallway",
                "所有人都倒着走的魔法走廊"
            ],
            [
                "the giant inside of Machine B-7",
                "B-7 贩卖机巨大的肚子里"
            ],
            [
                "the upside-down library",
                "倒挂在天花板上的图书馆"
            ]
        ],
        "connectors": [
            [
                "Suddenly, a soda can popped open like a portal and ",
                "突然，一罐汽水像传送门一样啪地弹开，"
            ],
            [
                "Right then, a pile of homework grew legs and ",
                "就在这时，一摞作业本长出了两条腿，"
            ],
            [
                "Out of nowhere, the hallway flipped sideways and ",
                "莫名其妙地，整条走廊横着转了九十度，"
            ],
            [
                "Before I could run, a giant clock rang thirteen times and ",
                "我还没来得及跑，巨型挂钟敲了十三下，"
            ],
            [
                "Next, a talking eraser jumped onto my nose and ",
                "紧接着，一块会说话的橡皮跳到了我鼻尖上，"
            ],
            [
                "In a flash, green bubbles filled the air and ",
                "眨眼间，空气中飘满了绿色泡泡，"
            ]
        ]
    },
    {
        "id": "cat_courtroom",
        "label": "🐱 喵星法庭奇案 (Midnight Cat Courtroom)",
        "title": "The 2 A.M. Cat Courtroom Trial · 凌晨两点喵星法庭奇案",
        "intro_en": "At two in the morning, Judge Ginger—a grumpy orange cat in a huge white wig—put our singing toaster on trial for stealing every left sock.",
        "intro_cn": "凌晨两点，戴着巨大白假发的暴躁橘猫法官“姜姜”开庭了——被告是我们家那台偷走所有左脚袜子的唱歌烤面包机。",
        "ending_en": "Judge Ginger banged a fishbone hammer, ordered the toaster to return forty-two socks, and fell asleep right on the witness table.",
        "ending_cn": "橘猫法官敲响鱼骨法槌，判烤面包机立刻归还四十二只左脚袜子，然后自己趴在证人席上呼呼大睡起来。",
        "actors": [
            [
                "Judge Ginger, the grumpy orange cat in a wig",
                "戴假发的暴躁橘猫法官姜姜"
            ],
            [
                "the sneaky vacuum cleaner lawyer",
                "鬼鬼祟祟的吸尘器大律师"
            ],
            [
                "a dramatic goldfish detective",
                "戏精金鱼大侦探"
            ]
        ],
        "sidekicks": [
            [
                "a guilty singing toaster",
                "一台心虚的唱歌烤面包机"
            ],
            [
                "a tiny mouse holding a toy gavel",
                "一只举着玩具法槌的小老鼠"
            ],
            [
                "a proud fridge guard",
                "一位骄傲的冰箱门卫"
            ]
        ],
        "props": [
            [
                "a mountain of stolen left socks",
                "一座被偷走的左脚袜子山"
            ],
            [
                "a shiny fishbone hammer",
                "一把亮晶晶的鱼骨法槌"
            ],
            [
                "a burnt piece of talking toast",
                "一片会说话的焦吐司"
            ]
        ],
        "places": [
            [
                "the 2 a.m. kitchen courtroom",
                "凌晨两点的厨房法庭"
            ],
            [
                "the giant sofa witness box",
                "巨型沙发证人席"
            ],
            [
                "the secret sock vault behind the fridge",
                "冰箱后面秘密的袜子金库"
            ]
        ],
        "connectors": [
            [
                "Suddenly, Judge Ginger banged the fishbone hammer and ",
                "突然，橘猫法官重重敲下鱼骨法槌，"
            ],
            [
                "Out of nowhere, the toaster popped up two smoky socks and ",
                "莫名其妙地，烤面包机弹出了两只冒烟的袜子，"
            ],
            [
                "Right then, every cat in the room hissed in shock and ",
                "就在这时，屋里所有的猫都震惊地哈起气来，"
            ],
            [
                "Next, the fridge door swung open with dramatic music and ",
                "紧接着，冰箱门伴着悬疑BGM猛地弹开，"
            ],
            [
                "Before the lawyer could sneeze, a flying slipper landed on the desk and ",
                "律师还没来得及打喷嚏，一只飞鞋砸在了桌子上，"
            ],
            [
                "Just then, the goldfish blew a giant bubble and ",
                "就在这时，金鱼侦探吹出一个巨大的泡泡，"
            ]
        ]
    },
    {
        "id": "dream_subway",
        "label": "🚇 午夜梦境地铁 (Midnight Dream Subway)",
        "title": "Express Train on Dream Line 99 · 午夜云端 99 号梦境地铁",
        "intro_en": "I stepped onto Dream Subway Line 99 floating high in the clouds, where a sleepy T-Rex played electric guitar and penguins skated down the aisle.",
        "intro_cn": "我登上了漂浮在云端的 99 号梦境地铁，车厢里有一只困倦的霸王龙在弹电吉他，企鹅们正穿着旱冰鞋在过道里巡逻。",
        "ending_en": "When the cloud train stopped at my bedroom window, I jumped out onto my pillow with a glowing ticket and a pocket full of star dust.",
        "ending_cn": "当云端列车停在我卧室窗边时，我一跃跳回枕头上，口袋里还装着一张发光车票和一把星尘。",
        "actors": [
            [
                "a sleepy T-Rex playing electric guitar",
                "弹电吉他的困倦霸王龙"
            ],
            [
                "a penguin ticket inspector on roller skates",
                "穿旱冰鞋的企鹅检票员"
            ],
            [
                "a giant pink jellyfish train driver",
                "巨型粉色水母地铁司机"
            ]
        ],
        "sidekicks": [
            [
                "a floating cloud sheep",
                "一只飘在半空的云朵小羊"
            ],
            [
                "a tiny robot selling star popcorn",
                "卖星星爆米花的小机器人"
            ],
            [
                "a giraffe sticking its head through the roof",
                "把头伸出车顶的长颈鹿"
            ]
        ],
        "props": [
            [
                "a cloud made of sweet cotton candy",
                "一朵棉花糖做的甜云"
            ],
            [
                "a bucket of glowing star popcorn",
                "一桶发光星星爆米花"
            ],
            [
                "a giant neon train ticket",
                "一张巨型霓虹地铁票"
            ]
        ],
        "places": [
            [
                "Subway Car 99 in the sky",
                "飞在云端里的 99 号车厢"
            ],
            [
                "the floating moon platform",
                "漂浮在月亮上的站台"
            ],
            [
                "the neon rainbow tunnel",
                "霓虹彩虹隧道"
            ]
        ],
        "connectors": [
            [
                "Suddenly, the train flew through a giant marshmallow cloud and ",
                "突然，列车冲进了一朵巨型棉花糖云里，"
            ],
            [
                "Right then, the T-Rex hit a super loud guitar note and ",
                "就在这时，霸王龙扫出一个震天响的吉他和弦，"
            ],
            [
                "Out of nowhere, gravity turned into trampolines and ",
                "莫名其妙地，车厢地板变成了大蹦床，"
            ],
            [
                "Next, the penguin inspector skated upside down on the ceiling and ",
                "紧接着，企鹅检票员倒挂在天花板上滑着旱冰，"
            ],
            [
                "Before the next stop, rainbow sparks burst from the seats and ",
                "还没到下一站，座椅里冒出了彩虹火花，"
            ],
            [
                "Just then, a glowing whale swam right past the window and ",
                "就在这时，一条发光的大鲸鱼从车窗外游过，"
            ]
        ]
    },
    {
        "id": "dino_gym",
        "label": "🦖 恐龙体育馆大乱斗 (Dino Gym Chaos)",
        "title": "Dodgeball with Dinosaurs in the Gym · 恐龙体育馆大乱斗",
        "intro_en": "When we opened the gym doors for PE class, three giant dinosaurs in neon sweatbands challenged our class to a dodgeball match.",
        "intro_cn": "体育课推开体育馆大门时，三只戴着霓虹发带的巨型恐龙突然向我们全班发起躲避球挑战！",
        "ending_en": "After the final whistle blew, the T-Rex signed our sneakers with a giant marker and stomped happily back into the locker room.",
        "ending_cn": "终场哨响后，霸王龙拿巨型马克笔在我们的运动鞋上签完名，心满意足地迈着大步回了更衣室。",
        "actors": [
            [
                "Coach Rex in neon sweatbands",
                "戴霓虹发带的霸王龙教练"
            ],
            [
                "a stretchy giraffe referee",
                "脖子超长的长颈鹿裁判"
            ],
            [
                "a super fast velociraptor goalie",
                "飞毛腿迅猛龙守门员"
            ]
        ],
        "sidekicks": [
            [
                "a bouncing basketball with tiny eyes",
                "一颗长着小眼睛的弹跳篮球"
            ],
            [
                "a tiny triceratops carrying water bottles",
                "扛着水壶的迷你三角龙"
            ],
            [
                "a loud whistle that talks back",
                "一只会顶嘴的大嗓门哨子"
            ]
        ],
        "props": [
            [
                "a glowing giant dodgeball",
                "一颗发光巨型躲避球"
            ],
            [
                "a stack of giant dino sneakers",
                "一摞超大号恐龙运动鞋"
            ],
            [
                "a bucket of fizzy sports punch",
                "一桶冒泡泡的运动果汁"
            ]
        ],
        "places": [
            [
                "the dino-packed school gym",
                "挤满恐龙的学校体育馆"
            ],
            [
                "the bouncy trampoline basketball court",
                "弹簧蹦床篮球场"
            ],
            [
                "the giant trophy locker room",
                "巨型奖杯更衣室"
            ]
        ],
        "connectors": [
            [
                "Suddenly, Coach Rex blew a foghorn whistle and ",
                "突然，霸王龙教练吹响雾笛哨子，"
            ],
            [
                "Right then, a glowing dodgeball bounced off the scoreboard and ",
                "就在这时，发光躲避球弹在记分牌上，"
            ],
            [
                "Out of nowhere, the gym mats started hopping like frogs and ",
                "莫名其妙地，体操垫像青蛙一样蹦了起来，"
            ],
            [
                "Next, a pterodactyl swooped down from the rafters and ",
                "紧接着，一只翼龙从屋梁俯冲下来，"
            ],
            [
                "Before we could dodge, the basketball hoop ran away and ",
                "我们还没来得及躲，篮球架自己长腿跑了，"
            ],
            [
                "Just then, the scoreboard flashed a silly emoji and ",
                "就在这时，记分牌闪出一个滑稽表情，"
            ]
        ]
    },
    {
        "id": "ghost_dorm",
        "label": "👻 幽灵宿舍睡衣派对 (Ghost Pajama Party)",
        "title": "Midnight Pajama Party with Friendly Ghosts · 幽灵宿舍睡衣派对",
        "intro_en": "At midnight, five goofy ghosts wearing striped pajamas floated out of the dorm wall and invited us to a pillow-fight championship.",
        "intro_cn": "半夜十二点，五只穿着条纹睡衣的搞笑小幽灵从宿舍墙里飘了出来，邀请我们参加枕头大战总决赛！",
        "ending_en": "Before the morning bell rang, the ghosts tucked everyone back into bed and left glowing glow-stick stars on every pillow.",
        "ending_cn": "早起铃响前，小幽灵们把大家都塞回被窝，还在每个枕头上留了一颗发光荧光星。",
        "actors": [
            [
                "Captain Boo in striped pajamas",
                "穿条纹睡衣的幽灵队长阿呜"
            ],
            [
                "a giggling skeleton DJ",
                "爱笑的骷髅DJ"
            ],
            [
                "a floating teddy bear king",
                "飘在半空的泰迪熊国王"
            ]
        ],
        "sidekicks": [
            [
                "a nervous glowing nightlight",
                "一盏紧张兮兮的发光小夜灯"
            ],
            [
                "a flying feather pillow",
                "一只会飞的羽毛枕头"
            ],
            [
                "a sneaky ghost puppy",
                "一只调皮的幽灵小奶狗"
            ]
        ],
        "props": [
            [
                "a glowing marshmallow pillow",
                "一只发光棉花糖枕头"
            ],
            [
                "a jar of giggling starlight",
                "一罐咯咯笑的星光"
            ],
            [
                "a pair of floating fuzzy slippers",
                "一双浮空毛绒拖鞋"
            ]
        ],
        "places": [
            [
                "the floating bunk-bed dorm",
                "飘在半空的上下铺宿舍"
            ],
            [
                "the glowing midnight hallway",
                "发着荧光的午夜走廊"
            ],
            [
                "the secret attic pillow fort",
                "阁楼里秘密的枕头堡垒"
            ]
        ],
        "connectors": [
            [
                "Suddenly, a blanket floated up like a magic carpet and ",
                "突然，一床被子像魔毯一样飘了起来，"
            ],
            [
                "Out of nowhere, feathers exploded like snow and ",
                "莫名其妙地，枕头羽毛像雪花一样炸开，"
            ],
            [
                "Right then, the bunk beds started spinning slowly and ",
                "就在这时，上下铺缓缓转起了圈，"
            ],
            [
                "Next, a ghost puppy barked rainbow bubbles and ",
                "紧接着，幽灵小狗汪汪吐出一串彩虹泡，"
            ],
            [
                "Just then, the alarm clock started beatboxing and ",
                "就在这时，床头闹钟开始打起B-box，"
            ],
            [
                "Before anyone yawned, the closet door sang a lullaby and ",
                "大家还没打哈欠，衣柜门唱起了摇篮曲，"
            ]
        ]
    },
    {
        "id": "pirate_pool",
        "label": "🏴‍☠️ 泳池海盗寻宝记 (Pirate Pool Adventure)",
        "title": "Rubber-Duck Pirates in the School Pool · 泳池海盗寻宝记",
        "intro_en": "Someone dropped a magic treasure map into the school swimming pool, and a pirate ship made of giant pool floats sailed right out of the deep end!",
        "intro_cn": "不知谁把一张魔法藏宝图掉进了学校泳池，一艘用巨型泳圈拼成的海盗船立刻从深水区开了出来！",
        "ending_en": "We finally opened the sunken treasure chest at the bottom of Lane 4 and found two hundred gold chocolate coins and a giant rubber duck.",
        "ending_cn": "我们终于在第四泳道池底打开了宝箱，里面装着两百枚金币巧克力和一只巨型橡皮鸭！",
        "actors": [
            [
                "Captain Quack, the pirate parrot",
                "海盗鹦鹉船长嘎嘎"
            ],
            [
                "a surfing octopus captain",
                "会冲浪的章鱼船长"
            ],
            [
                "a tiny crab with a giant eyepatch",
                "戴超大眼罩的小螃蟹"
            ]
        ],
        "sidekicks": [
            [
                "a squeaky lifeguard seagull",
                "一只惨叫海鸥救生员"
            ],
            [
                "a floating flamingo raft",
                "一只火烈鸟浮排"
            ],
            [
                "a diving dog in swimming goggles",
                "戴泳镜的潜水小狗"
            ]
        ],
        "props": [
            [
                "a chest of gold chocolate coins",
                "一箱金币巧克力"
            ],
            [
                "a giant foam pool noodle sword",
                "一根巨型泡沫泳池宝剑"
            ],
            [
                "a leaky plastic treasure map",
                "一张漏水的塑料藏宝图"
            ]
        ],
        "places": [
            [
                "the pirate swimming pool",
                "变成海盗湾的学校泳池"
            ],
            [
                "the giant inflatable pirate deck",
                "巨型充气海盗船甲板"
            ],
            [
                "the bubbly diving-board island",
                "冒泡泡的跳水台孤岛"
            ]
        ],
        "connectors": [
            [
                "Suddenly, a giant splash soaked the bleachers and ",
                "突然，一道巨浪浇湿了看台，"
            ],
            [
                "Right then, a rubber-duck cannon fired foam balls and ",
                "就在这时，橡皮鸭大炮射出一串泡沫球，"
            ],
            [
                "Out of nowhere, the pool water turned bright turquoise and ",
                "莫名其妙地，池水变成了荧光蓝绿色，"
            ],
            [
                "Next, a pirate parrot yelled 'Ahoy!' through a megaphone and ",
                "紧接着，海盗鹦鹉拿着喇叭大喊“起航啦！”，"
            ],
            [
                "Just then, a giant wave lifted the diving board and ",
                "就在这时，巨浪托起了跳水板，"
            ],
            [
                "Before anyone grabbed a towel, a flamingo float zoomed past and ",
                "大家还没抓毛巾，一只火烈鸟泳圈呼啸而过，"
            ]
        ]
    },
    {
        "id": "robot_bakery",
        "label": "🤖 失控机器人面包房 (Runaway Robot Bakery)",
        "title": "The Runaway Robot Bakery Explosion · 失控机器人面包房",
        "intro_en": "Our science club's baking robot accidentally pressed 'MAX SUGAR', turning the kitchen into a wild frosting volcano with dancing donuts!",
        "intro_cn": "科学社的烘焙机器人不小心按了“糖分拉满”键，整个厨房瞬间变成糖霜火山，甜甜圈满屋子乱跳！",
        "ending_en": "After we finally unplugged the robot's disco switch, every student walked home wearing a frosting mustache and carrying warm cupcakes.",
        "ending_cn": "好不容易拔掉机器人的迪斯科开关后，每个同学都顶着一嘴糖霜胡子，抱着热乎乎的纸杯蛋糕回家了。",
        "actors": [
            [
                "Chef Bot 9000 in a tall baker hat",
                "戴高厨师帽的 9000 号烘焙机器人"
            ],
            [
                "a giant talking gingerbread man",
                "巨型会说话的姜饼人"
            ],
            [
                "a speedy toaster on roller wheels",
                "装了轮子的极速烤面包机"
            ]
        ],
        "sidekicks": [
            [
                "a bouncing cinnamon roll",
                "一只弹跳肉桂卷"
            ],
            [
                "a tiny whisk spinning like a helicopter",
                "像直升机一样旋转的打蛋器"
            ],
            [
                "a giggling waffle maker",
                "一台爱笑的华夫饼机"
            ]
        ],
        "props": [
            [
                "a rocket-powered cupcake tray",
                "一盘火箭动力纸杯蛋糕"
            ],
            [
                "a giant rainbow frosting cannon",
                "一门巨型彩虹糖霜炮"
            ],
            [
                "a tower of wobbly jelly donuts",
                "一座摇摇晃晃的果酱甜甜圈塔"
            ]
        ],
        "places": [
            [
                "the runaway robot bakery",
                "彻底失控的机器人面包房"
            ],
            [
                "the sticky frosting mountain",
                "黏糊糊的糖霜大山"
            ],
            [
                "the giant glowing oven room",
                "巨型发光烤箱大厅"
            ]
        ],
        "connectors": [
            [
                "Suddenly, the oven dinged like a rocket launch and ",
                "突然，烤箱像火箭发射一样叮咚作响，"
            ],
            [
                "Out of nowhere, pink sprinkles rained from the fan and ",
                "莫名其妙地，吊扇撒下一场粉色糖针雨，"
            ],
            [
                "Right then, a giant croissant rolled across the counter and ",
                "就在这时，一个巨型牛角包滚过柜台，"
            ],
            [
                "Next, the frosting cannon hiccuped loudly and ",
                "紧接着，糖霜大炮大声打了个嗝，"
            ],
            [
                "Just then, twenty tiny muffins formed a conga line and ",
                "就在这时，二十个小马芬蛋糕排起了长龙舞，"
            ],
            [
                "Before we grabbed an apron, the flour bag popped open and ",
                "我们还没系上围裙，面粉袋啪地炸开了，"
            ]
        ]
    },
    {
        "id": "cheese_moon",
        "label": "🧀 月球芝士太空站 (Cheese Moon Station)",
        "title": "Field Trip to the Cheese Moon Station · 月球芝士太空站",
        "intro_en": "Our school bus took a wrong turn, flew straight into space, and landed on a bouncy moon actually made of warm melted cheddar cheese!",
        "intro_cn": "校车拐错了一个弯，居然一头冲进太空，降落在了一颗真的用热乎乎融化芝士做成的月球上！",
        "ending_en": "When the space bus zoomed back to Earth, our sneakers still squeaked with moon cheese and everyone brought home a glowing crater snack.",
        "ending_cn": "太空校车冲回地球后，我们的鞋底还沾着嘎吱响的月球芝士，每人兜里都揣着一块发光芝士陨石。",
        "actors": [
            [
                "Astronaut Cow in a shiny space helmet",
                "戴闪亮太空头盔的宇航员奶牛"
            ],
            [
                "a bouncing moon-mouse commander",
                "一蹦三尺高的月球老鼠指挥官"
            ],
            [
                "a floating satellite with goofy eyes",
                "一颗长着滑稽大眼睛的卫星"
            ]
        ],
        "sidekicks": [
            [
                "a tiny rocket-powered hamster",
                "一只背着小火箭的仓鼠"
            ],
            [
                "a glowing moon rock that giggles",
                "一块会咯咯笑的发光月球石"
            ],
            [
                "a bouncy alien space dog",
                "一只弹跳外星太空狗"
            ]
        ],
        "props": [
            [
                "a giant slice of glowing moon cheese",
                "一大块发光月球芝士"
            ],
            [
                "a jetpack filled with fizzy soda",
                "一个装满汽水的喷气背包"
            ],
            [
                "a shiny silver space lunchbox",
                "一个亮晶晶的银色太空饭盒"
            ]
        ],
        "places": [
            [
                "the bouncy Cheese Moon Station",
                "软弹弹的月球芝士太空站"
            ],
            [
                "the zero-gravity crater playground",
                "失重陨石坑游乐场"
            ],
            [
                "the glowing Milky Way snack deck",
                "发光银河零食甲板"
            ]
        ],
        "connectors": [
            [
                "Suddenly, everyone bounced ten feet into space and ",
                "突然，所有人一脚弹到了三米高的半空，"
            ],
            [
                "Out of nowhere, a cheese meteor bounced past like a beach ball and ",
                "莫名其妙地，一颗芝士流星像沙滩球一样弹过，"
            ],
            [
                "Right then, the space helmet radio played silly polka music and ",
                "就在这时，太空头盔对讲机放起了搞笑舞曲，"
            ],
            [
                "Next, a herd of space sheep floated past the window and ",
                "紧接着，一群太空小羊从舷窗外飘过，"
            ],
            [
                "Just then, our boots stuck to a giant cheese puddle and ",
                "就在这时，我们的靴子粘进了一滩巨型芝士里，"
            ],
            [
                "Before mission control could call, a glowing comet honked like a goose and ",
                "地面指挥还没来得及呼叫，一颗彗星像大鹅一样鸣笛飞过，"
            ]
        ]
    },
    {
        "id": "ninja_hamster",
        "label": "🐹 忍者仓鼠秘密基地 (Ninja Hamster HQ)",
        "title": "Secret Mission at Ninja Hamster HQ · 忍者仓鼠秘密基地",
        "intro_en": "Behind the classroom bookshelf, I found a tiny glowing tunnel leading straight into the secret underground headquarters of twelve ninja hamsters!",
        "intro_cn": "教室书架后面藏着一条发光小地道，钻进去居然是十二只忍者仓鼠的地下秘密总部！",
        "ending_en": "Master Whiskers awarded me a tiny black ninja headband and sent me back through the bookshelf with a pocketful of sunflower seeds.",
        "ending_cn": "胡须大师授予我一条迷你黑色忍者头带，还塞给我满口袋葵花籽，护送我钻回了教室书架。",
        "actors": [
            [
                "Master Whiskers, the ninja hamster boss",
                "忍者仓鼠老大胡须大师"
            ],
            [
                "a stealthy guinea pig spy",
                "潜行豚鼠特工"
            ],
            [
                "a karate-chopping chinchilla",
                "会空手道的龙猫大师"
            ]
        ],
        "sidekicks": [
            [
                "a tiny mouse carrying a smoke bomb",
                "拎着烟雾弹的小老鼠"
            ],
            [
                "a spinning hamster wheel drone",
                "高速旋转的仓鼠滚轮无人机"
            ],
            [
                "a chubby squirrel ninja rookie",
                "胖嘟嘟的松鼠忍者菜鸟"
            ]
        ],
        "props": [
            [
                "a pouch of super-fast sunflower seeds",
                "一袋极速葵花籽"
            ],
            [
                "a glowing cardboard ninja star",
                "一枚发光纸板手里剑"
            ],
            [
                "a tiny grappling hook made of spaghetti",
                "一副意大利面做的抓钩"
            ]
        ],
        "places": [
            [
                "the secret Ninja Hamster HQ",
                "神秘的忍者仓鼠秘密基地"
            ],
            [
                "the giant spinning hamster-wheel room",
                "巨型仓鼠滚轮训练室"
            ],
            [
                "the underground snack tunnel",
                "地下零食秘密通道"
            ]
        ],
        "connectors": [
            [
                "Suddenly, a tiny smoke bomb popped with cinnamon smell and ",
                "突然，一颗小烟雾弹啪地炸出肉桂香味，"
            ],
            [
                "Right then, three ninja hamsters backflipped off the lamp and ",
                "就在这时，三只忍者仓鼠从台灯上后空翻落地，"
            ],
            [
                "Out of nowhere, a giant hamster wheel spun at turbo speed and ",
                "莫名其妙地，巨型滚轮开启涡轮加速，"
            ],
            [
                "Next, a tiny bamboo gong rang across the tunnel and ",
                "紧接着，地道里响起一声迷你竹锣，"
            ],
            [
                "Just then, sunflower seeds rained from a hidden trapdoor and ",
                "就在这时，暗门打开下起一阵葵花籽雨，"
            ],
            [
                "Before I could blink, a ninja guinea pig slid down a rope and ",
                "我还没眨眼，一只豚鼠特工顺着绳子滑了下来，"
            ]
        ]
    },
    {
        "id": "wizard_dentist",
        "label": "🪄 巫师牙医魔法诊所 (Wizard Dentist Clinic)",
        "title": "Chaos at the Wizard Dentist's Clinic · 巫师牙医魔法诊所",
        "intro_en": "Instead of a normal checkup, my new dentist wore a starry wizard hat and used a glowing magic wand that made toothbrushes fly around the room!",
        "intro_cn": "我的新牙医头戴星空巫师帽，手里挥的不是小镜子而是发光魔杖，满屋子牙刷全在天花板上乱飞！",
        "ending_en": "When the spell wore off, my teeth sparkled like tiny flashlights and the wizard gave me a sticker that actually sang opera!",
        "ending_cn": "魔法散去后，我的牙齿亮得像小手电筒，巫师牙医还送了我一张真会唱歌剧的贴纸！",
        "actors": [
            [
                "Dr. Sparkle, the wizard dentist",
                "巫师牙医闪亮博士"
            ],
            [
                "a giant singing molar statue",
                "一座会唱歌的巨型臼齿雕像"
            ],
            [
                "a flying broomstick nurse",
                "骑扫帚的飞天护士"
            ]
        ],
        "sidekicks": [
            [
                "a dancing electric toothbrush",
                "一支跳踢踏舞的电动牙刷"
            ],
            [
                "a bubbling mint toothpaste cloud",
                "一团冒泡泡的薄荷牙膏云"
            ],
            [
                "a tiny dragon blowing minty frost",
                "一只喷薄荷冷气的小龙"
            ]
        ],
        "props": [
            [
                "a glowing mint-flavored magic wand",
                "一根发光薄荷味魔杖"
            ],
            [
                "a giant bottle of sparkling bubble rinse",
                "一大瓶闪亮泡泡漱口水"
            ],
            [
                "a rainbow floss lasso",
                "一根彩虹牙线套索"
            ]
        ],
        "places": [
            [
                "the Wizard Dentist's floating clinic",
                "浮空巫师牙医魔法诊所"
            ],
            [
                "the giant spinning dental chair",
                "巨型旋转魔法牙医椅"
            ],
            [
                "the minty bubble waiting room",
                "薄荷泡泡候诊大厅"
            ]
        ],
        "connectors": [
            [
                "Suddenly, a magic toothbrush zoomed by like a jet and ",
                "突然，一支魔法牙刷像喷气机一样呼啸而过，"
            ],
            [
                "Out of nowhere, purple mint bubbles popped everywhere and ",
                "莫名其妙地，紫色薄荷泡泡满屋子乱炸，"
            ],
            [
                "Right then, the wizard chair spun three times in the air and ",
                "就在这时，魔法牙医椅在半空转了三圈，"
            ],
            [
                "Next, a tiny dragon sneezed glittery toothpaste and ",
                "紧接着，小龙打了个喷嚏喷出闪粉牙膏，"
            ],
            [
                "Just then, the waiting-room fish tank started glowing neon green and ",
                "就在这时，候诊鱼缸亮起了霓虹绿光，"
            ],
            [
                "Before I could open my mouth, a wand shot out rubber stars and ",
                "我还没张嘴，魔杖射出一串橡皮小星星，"
            ]
        ]
    },
    {
        "id": "shark_library",
        "label": "🦈 鲨鱼馆长的海底图书馆 (Shark Underwater Library)",
        "title": "Quiet Please! The Shark's Underwater Library · 鲨鱼馆长的海底图书馆",
        "intro_en": "At the bottom of a giant glass aquarium, a polite great white shark wearing tiny reading glasses ran the world's strangest waterproof library!",
        "intro_cn": "在一座巨型玻璃水族箱底，一条戴着迷你老花镜的礼貌大白鲨，居然经营着全世界最离奇的防水图书馆！",
        "ending_en": "Before we swam back to the surface, Librarian Shark stamped our hands with glowing jellyfish ink and reminded us to return our books on time.",
        "ending_cn": "游回水面前，鲨鱼馆长用发光水母印泥在我们手背盖了章，温柔提醒大家千万别逾期还书。",
        "actors": [
            [
                "Librarian Shark in reading glasses",
                "戴老花镜的大白鲨馆长"
            ],
            [
                "a wise giant sea turtle",
                "博学的巨型大海龟"
            ],
            [
                "an octopus shelving eight books at once",
                "同时整理八本书的章鱼管理员"
            ]
        ],
        "sidekicks": [
            [
                "a glowing lanternfish reading lamp",
                "一条发光灯笼鱼台灯"
            ],
            [
                "a noisy crab whispering 'SHHH!'",
                "一只拼命嘘声的大螃蟹"
            ],
            [
                "a seahorse pushing a tiny book cart",
                "推着迷你还书车的小海马"
            ]
        ],
        "props": [
            [
                "a waterproof comic book made of kelp",
                "一本海带做的防水漫画书"
            ],
            [
                "a giant glowing pearl bookmark",
                "一枚巨型发光珍珠书签"
            ],
            [
                "a bubble-powered library stamp",
                "一枚泡泡动力借书印章"
            ]
        ],
        "places": [
            [
                "the Shark's underwater library",
                "鲨鱼馆长的海底图书馆"
            ],
            [
                "the sunken coral reading room",
                "沉船珊瑚阅览室"
            ],
            [
                "the giant glass bubble study dome",
                "巨型玻璃泡泡自习穹顶"
            ]
        ],
        "connectors": [
            [
                "Suddenly, a giant bubble floated up carrying ten books and ",
                "突然，一个巨型泡泡托着十本书飘了上去，"
            ],
            [
                "Right then, Librarian Shark whispered 'Shhh!' so loudly that ",
                "就在这时，鲨鱼馆长大声嘘了一声，"
            ],
            [
                "Out of nowhere, a school of neon fish formed an arrow and ",
                "莫名其妙地，一群霓虹小鱼排成箭头，"
            ],
            [
                "Next, an octopus accidentally tossed five encyclopedias and ",
                "紧接着，章鱼手一滑抛飞了五本百科全书，"
            ],
            [
                "Just then, a friendly whale pressed its nose against the glass and ",
                "就在这时，一条友好大鲸鱼把鼻子贴在玻璃上，"
            ],
            [
                "Before anyone turned a page, a crab rang the overdue bell and ",
                "大家还没翻页，螃蟹敲响了逾期还书铃，"
            ]
        ]
    },
    {
        "id": "time_toilet",
        "label": "🚽 时空穿梭校园洗手间 (Time-Travel Restroom)",
        "title": "Flush to the Future: The Time-Travel Restroom · 时空穿梭校园洗手间",
        "intro_en": "Stall #3 in the third-floor school restroom had a golden handle—pulling it flashed rainbow lightning and sent us zooming through time!",
        "intro_cn": "教学楼三楼洗手间三号隔间里有个黄金冲水把手——一拉下去闪电四射，直接把我们送进了时空隧道！",
        "ending_en": "With one last dramatic flush, we popped right back into the hallway five minutes before the bell, holding a medieval knight's rubber duck.",
        "ending_cn": "随着最后一声轰鸣，我们准时回到上课前五分钟的走廊，手里还莫名多了一只中世纪骑士的橡皮鸭。",
        "actors": [
            [
                "a confused medieval knight in shiny armor",
                "一脸懵圈的中世纪铁甲骑士"
            ],
            [
                "a futuristic robot janitor from year 3099",
                "来自 3099 年的未来机器人保洁员"
            ],
            [
                "a time-traveling caveman with a smartphone",
                "拿着智能手机的穿越原始人"
            ]
        ],
        "sidekicks": [
            [
                "a talking golden toilet-paper roll",
                "一卷会说话的黄金卫生纸"
            ],
            [
                "a flying soap dispenser",
                "一个会飞的洗手液瓶"
            ],
            [
                "a super loud electric hand dryer",
                "一台超大声的魔法烘手机"
            ]
        ],
        "props": [
            [
                "a glowing golden plunger of destiny",
                "一根发光命运黄金马桶搋"
            ],
            [
                "a waterproof time-travel pass",
                "一张防水时空通行证"
            ],
            [
                "a sparkling bubble soap bar",
                "一块闪闪发光的泡泡肥皂"
            ]
        ],
        "places": [
            [
                "the Time-Travel Restroom Stall #3",
                "三号时空穿梭隔间"
            ],
            [
                "the swirling rainbow time-vortex",
                "旋转的彩虹时空漩涡"
            ],
            [
                "the futuristic year-3099 hallway",
                "3099 年的未来教学楼走廊"
            ]
        ],
        "connectors": [
            [
                "Suddenly, the hand dryer blasted a time whirlwind and ",
                "突然，烘手机吹出一股时空龙卷风，"
            ],
            [
                "Out of nowhere, the mirror opened like a glowing portal and ",
                "莫名其妙地，洗手镜像传送门一样打开，"
            ],
            [
                "Right then, a caveman popped out wearing neon sneakers and ",
                "就在这时，一个穿着霓虹球鞋的原始人蹦了出来，"
            ],
            [
                "Next, giant soap bubbles lifted everyone off the tiles and ",
                "紧接着，巨型肥皂泡把所有人都托离了瓷砖，"
            ],
            [
                "Just then, a golden clock spun backwards at lightning speed and ",
                "就在这时，黄金挂钟以闪电速度倒转起来，"
            ],
            [
                "Before anyone washed their hands, a robot knight saluted and ",
                "大家还没来得及洗手，一位机器人骑士敬了个礼，"
            ]
        ]
    },
    {
        "id": "unicorn_bus",
        "label": "🦄 独角兽校车飞天记 (Flying Unicorn Bus)",
        "title": "Airborne on the Flying Unicorn School Bus · 独角兽校车飞天记",
        "intro_en": "Instead of our regular yellow bus, a giant sparkling unicorn with rainbow wings pulled up to the curb and honked a musical horn!",
        "intro_cn": "今天停在路边的不是普通黄校车，而是一辆长着彩虹翅膀的巨型独角兽校车，喇叭按出来还是交响乐！",
        "ending_en": "After looping around three puffy clouds, the unicorn bus parachuted smoothly onto the school driveway right before morning homeroom.",
        "ending_cn": "绕着三朵蓬松白云翻完筋斗后，独角兽校车打开彩虹降落伞，卡着早自习的铃声稳稳降落在校门口。",
        "actors": [
            [
                "Captain Sparkle, the unicorn bus driver",
                "独角兽校车司机闪亮船长"
            ],
            [
                "a singing cloud dragon",
                "会唱歌的云朵小龙"
            ],
            [
                "a tiny fairy crossing guard",
                "拿着荧光指挥棒的小仙女交警"
            ]
        ],
        "sidekicks": [
            [
                "a giggling rainbow seat belt",
                "一条会咯咯笑的彩虹安全带"
            ],
            [
                "a flying backpack with mini wings",
                "一个长着小翅膀的飞天书包"
            ],
            [
                "a fluffy poodle wearing aviator goggles",
                "戴飞行员护目镜的毛绒贵宾犬"
            ]
        ],
        "props": [
            [
                "a bucket of edible rainbow glitter",
                "一桶能吃的彩虹亮片糖"
            ],
            [
                "a giant marshmallow parachute",
                "一顶巨型棉花糖降落伞"
            ],
            [
                "a musical cloud horn",
                "一只音乐云朵大喇叭"
            ]
        ],
        "places": [
            [
                "the Flying Unicorn School Bus",
                "飞在天上的独角兽校车"
            ],
            [
                "the cotton-candy sky highway",
                "棉花糖天空高速公路"
            ],
            [
                "the rainbow cloud parking lot",
                "彩虹云朵空中停车场"
            ]
        ],
        "connectors": [
            [
                "Suddenly, the bus sprouted giant rainbow wings and ",
                "突然，校车展开一对巨型彩虹翅膀，"
            ],
            [
                "Right then, glitter fireworks popped out of the exhaust pipe and ",
                "就在这时，排气管喷出了一串亮片烟花，"
            ],
            [
                "Out of nowhere, we flew upside down through a double rainbow and ",
                "莫名其妙地，我们倒着穿过了双彩虹，"
            ],
            [
                "Next, a flock of singing geese flew right beside our seats and ",
                "紧接着，一群爱唱歌的大鹅和我们并排齐飞，"
            ],
            [
                "Just then, the bus horn played a rock-and-roll solo and ",
                "就在这时，校车喇叭飙起一段摇滚独奏，"
            ],
            [
                "Before we reached the clouds, a flying backpack sneezed confetti and ",
                "还没飞进云层，飞天书包打了个喷嚏喷出漫天彩纸，"
            ]
        ]
    }
];

    const WORD_STORY_BEATS = {
    "a class act": [
        "everyone cheered because {HERO} was truly {WORD_TAG}, sharing {PROP} even with the shyest monster.",
        "全场欢呼起来，因为{HERO_CN}真是位“{MEANING_TAG}”，连最害羞的小怪兽都分到了{PROP_CN}。"
    ],
    "abound": [
        "{PLACE} started to {WORD_TAG} with tiny dancing frogs and piles of {PROP}!",
        "{PLACE_CN}里突然开始“{MEANING_TAG}”着跳舞小青蛙和成堆的{PROP_CN}！"
    ],
    "abstain": [
        "when {HERO} asked who wanted to eat pickle ice cream, {SIDEKICK} chose to {WORD_TAG} and hid under a chair.",
        "当{HERO_CN}问谁想吃酸黄瓜冰淇淋时，{SIDEKICK_CN}果断选择“{MEANING_TAG}”，一头钻到椅子底下。"
    ],
    "accelerate": [
        "{HERO} pushed the giant turbo pedal to {WORD_TAG} straight past {PLACE} at rocket speed!",
        "{HERO_CN}一脚踩下巨型加速踏板，以火箭般的速度“{MEANING_TAG}”冲过了{PLACE_CN}！"
    ],
    "ad hominem": [
        "instead of proving where the missing pizza went, {SIDEKICK} yelled an {WORD_TAG} insult about {HERO}'s funny hat!",
        "{SIDEKICK_CN}不解释披萨去哪儿了，反而对着{HERO_CN}的怪帽子发起了“{MEANING_TAG}”！"
    ],
    "adequate": [
        "we checked our pockets and smiled because we had {WORD_TAG} snacks and {PROP} to survive the crazy night.",
        "我们翻了翻口袋笑了起来，因为手头有“{MEANING_TAG}”的零食和{PROP_CN}熬过这个疯狂的夜晚。"
    ],
    "afterthought": [
        "as a silly {WORD_TAG}, {HERO} taped a rubber duck onto {PROP}, and it somehow fixed everything!",
        "作为一个搞笑的“{MEANING_TAG}”，{HERO_CN}随手把一只橡皮鸭粘在{PROP_CN}上，结果居然修好了所有问题！"
    ],
    "agitation": [
        "a sudden wave of {WORD_TAG} rippled through the crowded hallway when the surprise schedule change was posted.",
        "突如其来的日程变动贴出来后，拥挤的走廊里顿时泛起一阵“{MEANING_TAG}”。"
    ],
    "ajar": [
        "the secret door to {PLACE} was left slightly {WORD_TAG}, and ten glowing eyes peeked right out at us!",
        "通往{PLACE_CN}的秘密大门微微“{MEANING_TAG}”，十只发光的大眼睛正从门缝里偷看我们！"
    ],
    "assumption": [
        "{SIDEKICK} made the wild {WORD_TAG} that {PROP} could fly, so it tossed everything out the window!",
        "{SIDEKICK_CN}做了个离谱的“{MEANING_TAG}”，以为{PROP_CN}会飞，结果把东西全扔出了窗外！"
    ],
    "balance out": [
        "dropping ten watermelons on the left side helped {WORD_TAG} the giant seesaw inside {PLACE}.",
        "往左边扔下十个大西瓜，终于让{PLACE_CN}里的巨型跷跷板实现了“{MEANING_TAG}”。"
    ],
    "be beside oneself with": [
        "when {PROP} started singing pop songs, {HERO} seemed to {WORD_TAG} pure joy and danced on the table!",
        "看到{PROP_CN}突然唱起流行歌，{HERO_CN}简直“{MEANING_TAG}”狂喜，直接跳上桌子扭了起来！"
    ],
    "be rife with": [
        "{PLACE} turned out to {WORD_TAG} giggling ghosts hiding behind every single chair.",
        "大家发现{PLACE_CN}里居然“{MEANING_TAG}”着躲在每把椅子后面偷笑的小幽灵。"
    ],
    "bellow": [
        "{HERO} stood on a giant pizza box and began to {WORD_TAG} so loudly that the windows shook!",
        "{HERO_CN}站上一个巨型披萨盒，开始放声“{MEANING_TAG}”，把窗户都震得嗡嗡响！"
    ],
    "bellwether": [
        "everyone watched {SIDEKICK}'s glowing nose because it was a magic {WORD_TAG} that warned when trouble was coming.",
        "大家都盯着{SIDEKICK_CN}发光的鼻子，因为它是预测怪事即将发生的神奇“{MEANING_TAG}”。"
    ],
    "beneficiary": [
        "in the end, a tiny sleepy hamster was the surprise {WORD_TAG} who got all of {PROP} for free!",
        "结果一只爱打瞌睡的小仓鼠成了意想不到的“{MEANING_TAG}”，白白拿走了全部{PROP_CN}！"
    ],
    "blinkered": [
        "{SIDEKICK} had such a {WORD_TAG} mind that it refused to believe a giant cow was floating right above {PLACE}!",
        "{SIDEKICK_CN}的想法太“{MEANING_TAG}”了，死活不肯相信一头巨型奶牛正飘在{PLACE_CN}头顶！"
    ],
    "blurt": [
        "nervous under the spotlight, the youngest witness almost managed to {WORD_TAG} out the surprise before the curtain rose.",
        "聚光灯下太过紧张，年纪最小的目击者在帷幕拉开前差点把秘密“{MEANING_TAG}”。"
    ],
    "botch": [
        "{SIDEKICK} tried to juggle three bowls of hot soup, only to {WORD_TAG} the trick and splash {HERO}!",
        "{SIDEKICK_CN}想杂耍抛三碗热汤，结果彻底把表演“{MEANING_TAG}”了，溅了{HERO_CN}一身！"
    ],
    "braggart": [
        "a loud {WORD_TAG} claimed he could eat {PROP} in one bite, then immediately hiccuped rainbow bubbles!",
        "一个爱炫耀的“{MEANING_TAG}”吹牛说能一口吃掉{PROP_CN}，结果当场打出一串彩虹嗝！"
    ],
    "buoy": [
        "a giant smiling cloud floated down to {WORD_TAG} our spirits and lift {HERO} right off the floor!",
        "一朵咧嘴大笑的巨型云朵飘下来“{MEANING_TAG}”大家的士气，还顺手把{HERO_CN}托离了地面！"
    ],
    "bystander": [
        "a shocked {WORD_TAG} holding a banana just stared with a wide-open mouth as {HERO} zoomed past!",
        "一个拿着香蕉的惊呆“{MEANING_TAG}”张大嘴巴，眼睁睁看着{HERO_CN}呼啸而过！"
    ],
    "cache": [
        "{HERO} lifted a loose floor tile and found a secret {WORD_TAG} stuffed with {PROP} and twenty alarm clocks!",
        "{HERO_CN}掀开一块松动的地砖，发现了一个塞满{PROP_CN}和二十个闹钟的秘密“{MEANING_TAG}”！"
    ],
    "canvass": [
        "{SIDEKICK} ran around {PLACE} with a megaphone to {WORD_TAG} every weird creature for their favorite ice cream flavor.",
        "{SIDEKICK_CN}拿着大喇叭在{PLACE_CN}里满场跑，挨个“{MEANING_TAG}”每只奇怪生物最爱的冰淇淋口味。"
    ],
    "casual": [
        "even while a giant purple octopus floated overhead, {HERO} stayed totally {WORD_TAG} and sipped orange juice.",
        "就算头顶飘着一只巨型紫章鱼，{HERO_CN}依然超级“{MEANING_TAG}”地喝着橙汁。"
    ],
    "caustic": [
        "a talking cactus made a {WORD_TAG} joke about {SIDEKICK}'s haircut that made everyone gasp!",
        "一盆会说话的仙人掌对着{SIDEKICK_CN}的发型开了个“{MEANING_TAG}”的毒舌玩笑，全场倒吸一口凉气！"
    ],
    "chronological": [
        "the archivist carefully placed every dated photograph in {WORD_TAG} order across the long library table.",
        "档案员小心翼翼地把每张标有日期的老照片在长桌上一字排开，严格遵循“{MEANING_TAG}”次序。"
    ],
    "circumvent": [
        "to {WORD_TAG} the snoring dragon guarding {PLACE}, {HERO} tiptoed across the ceiling wearing sticky shoes!",
        "为了“{MEANING_TAG}”守在{PLACE_CN}门口打呼噜的巨龙，{HERO_CN}穿着粘粘鞋从天花板上踮脚爬了过去！"
    ],
    "clarification": [
        "everyone raised their hands asking for {WORD_TAG} after {HERO} shouted a rule in backward penguin language!",
        "{HERO_CN}用倒着说的企鹅语喊完规则后，所有人齐刷刷举手要求“{MEANING_TAG}”！"
    ],
    "clutter": [
        "we tripped over a wild {WORD_TAG} of mismatched shoes, rubber chickens, and {PROP} in {PLACE}.",
        "我们在{PLACE_CN}里被一堆乱七八糟的散落鞋子、惨叫鸡和{PROP_CN}组成的“{MEANING_TAG}”绊了个跟头。"
    ],
    "commune with": [
        "{HERO} sat cross-legged on top of {PROP} to quietly {WORD_TAG} a wise old goldfish.",
        "{HERO_CN}盘腿坐在{PROP_CN}顶上，闭眼与一条充满智慧的老金鱼进行“{MEANING_TAG}”。"
    ],
    "comply": [
        "even the grumpy robot had to {WORD_TAG} when {HERO} waved a giant glowing banana like a magic wand!",
        "当{HERO_CN}挥舞着一根巨型发光香蕉当魔杖时，连暴躁机器人都乖乖选择“{MEANING_TAG}”！"
    ],
    "composure": [
        "even when three frogs jumped onto her head, {HERO} kept her cool {WORD_TAG} and kept talking.",
        "就算三只青蛙跳到头顶上，{HERO_CN}依然保持着淡定的“{MEANING_TAG}”，面不改色地继续讲话。"
    ],
    "console": [
        "we brought warm cookies to {WORD_TAG} {SIDEKICK}, who was crying because its pet rock ran away.",
        "我们端来热饼干去“{MEANING_TAG}”{SIDEKICK_CN}，它正因为自己的宠物石头离家出走而大哭呢。"
    ],
    "contrive": [
        "{HERO} used tape, three umbrellas, and {PROP} to {WORD_TAG} a crazy flying skateboard!",
        "{HERO_CN}用胶带、三把雨伞和{PROP_CN}“{MEANING_TAG}”出了一块疯狂的飞行滑板！"
    ],
    "countenance": [
        "the fair referee wore a calm {WORD_TAG} and refused to allow even the slightest unfair trick during the finals.",
        "公正的裁判神情从容，摆出沉静的“{MEANING_TAG}”，绝不容忍决赛中出现丝毫小动作。"
    ],
    "deep pocket": [
        "luckily, a rich talking beaver with a {WORD_TAG} showed up and bought giant pizzas for everyone in {PLACE}!",
        "幸好一只拥有“{MEANING_TAG}”的土豪海狸现身了，给{PLACE_CN}里的每个人都买了超大披萨！"
    ],
    "demure": [
        "the giant spiky monster tried to look shy and {WORD_TAG} while wearing a tiny pink bow!",
        "那只长满尖刺的巨兽戴着一个迷你粉红蝴蝶结，努力装出一副害羞又“{MEANING_TAG}”的样子！"
    ],
    "despondent": [
        "{SIDEKICK} looked super {WORD_TAG} after dropping its favorite sandwich right into {PROP}.",
        "{SIDEKICK_CN}把最爱的三明治掉进{PROP_CN}里后，整个人变得超级“{MEANING_TAG}”。"
    ],
    "detestable": [
        "everyone agreed that the evil homework-eating slime had a truly {WORD_TAG} habit of burping garlic.",
        "大家一致认为，那团爱吃作业的邪恶史莱姆有个实在“{MEANING_TAG}”的毛病——老爱打大蒜味的嗝。"
    ],
    "dialogue": [
        "we watched a hilarious {WORD_TAG} between {HERO} and a stubborn sandwich that refused to be eaten!",
        "我们围观了一场{HERO_CN}和一块死活不肯被吃掉的倔强三明治之间的爆笑“{MEANING_TAG}”！"
    ],
    "dilapidated": [
        "we spotted a creaky, {WORD_TAG} treehouse floating in the middle of {PLACE} with a neon sign on it.",
        "我们在{PLACE_CN}正中央发现了一座咯吱作响、破破烂烂的“{MEANING_TAG}”树屋，上面还挂着霓虹灯牌。"
    ],
    "diminish": [
        "as dusk settled over the valley, the fierce wind began to {WORD_TAG} until only a gentle breeze remained.",
        "夜幕降临山谷，猛烈的山风开始逐渐“{MEANING_TAG}”，最后只剩下习习微风。"
    ],
    "dismantle": [
        "{SIDEKICK} used a tiny plastic fork to {WORD_TAG} the evil alarm clock into twenty bouncing springs!",
        "{SIDEKICK_CN}拿一把小塑料叉，几下就把邪恶闹钟“{MEANING_TAG}”成了二十个乱蹦的弹簧！"
    ],
    "down": [
        "the giant balloon suddenly zoomed {WORD_TAG} toward {PLACE} and bounced like a huge basketball!",
        "那个巨型气球突然猛地朝“{MEANING_TAG}”俯冲向{PLACE_CN}，像个大篮球一样弹了起来！"
    ],
    "downtrodden": [
        "{HERO} stood up for the {WORD_TAG} classroom erasers that had been bossed around by giant markers all year.",
        "{HERO_CN}挺身而出，替一整年都被巨型马克笔欺负的“{MEANING_TAG}”橡皮擦们打抱不平。"
    ],
    "draw the line": [
        "we laughed at the flying cows, but {HERO} had to {WORD_TAG} when a goat tried to eat {PROP}!",
        "飞天奶牛我们还能笑出来，但当一只山羊试图啃掉{PROP_CN}时，{HERO_CN}必须“{MEANING_TAG}”了！"
    ],
    "duplicity": [
        "we uncovered {SIDEKICK}'s sneaky {WORD_TAG} when it pretended to sleep while secretly stealing {PROP}!",
        "{SIDEKICK_CN}一边装睡一边偷拿{PROP_CN}，大家当场拆穿了它鬼鬼祟祟的“{MEANING_TAG}”！"
    ],
    "echt": [
        "everyone gasped when the talking cat proved {PROP} was an {WORD_TAG} magic treasure from 300 years ago—not a cheap toy!",
        "会说话的小猫证明{PROP_CN}是三百年前“{MEANING_TAG}”魔法宝藏、绝非廉价玩具时，全场都倒吸了一口凉气！"
    ],
    "embargo": [
        "{HERO} declared a strict {WORD_TAG} on broccoli inside {PLACE}—not a single green piece could enter!",
        "{HERO_CN}在{PLACE_CN}里宣布对西兰花实施严格的“{MEANING_TAG}”——连一朵绿菜花都不准进来！"
    ],
    "embezzle": [
        "we caught {SIDEKICK} trying to {WORD_TAG} all the snack coins and hide them inside {PROP}!",
        "我们当场抓到{SIDEKICK_CN}企图“{MEANING_TAG}”全班的零食硬币，还想藏进{PROP_CN}里！"
    ],
    "emblem": [
        "a shiny golden potato was painted on the wall of {PLACE} as our silly secret {WORD_TAG}.",
        "{PLACE_CN}的墙上画着一颗闪闪发光的黄金土豆，当成我们搞笑的秘密“{MEANING_TAG}”。"
    ],
    "enchant": [
        "the glowing paper lanterns and soft flute melody managed to {WORD_TAG} every visitor strolling beside the lake.",
        "璀璨的纸灯笼和悠扬的笛声让湖畔漫步的每一位游客都为之“{MEANING_TAG}”。"
    ],
    "enterprising": [
        "an {WORD_TAG} little squirrel set up a tiny stand inside {PLACE} selling invisible umbrellas for two shiny coins!",
        "一只极具头脑、十分“{MEANING_TAG}”的小松鼠在{PLACE_CN}里支了个小摊，两枚亮币卖一把隐形雨伞！"
    ],
    "entice": [
        "{HERO} waved a warm cheesy pizza to {WORD_TAG} the giant grumpy monster out of its hiding spot!",
        "{HERO_CN}晃动着一块热乎乎的芝士披萨，成功“{MEANING_TAG}”那只暴躁巨兽走出藏身处！"
    ],
    "erode": [
        "the fizzy rainbow soda began to {WORD_TAG} the chocolate floor of {PLACE} until our shoes sank in!",
        "冒泡泡的彩虹汽水开始“{MEANING_TAG}”{PLACE_CN}的巧克力地板，把我们的鞋都陷了进去！"
    ],
    "farce": [
        "the serious talent show turned into a total {WORD_TAG} when ten ducks marched across the stage wearing socks!",
        "十只穿着袜子的鸭子排着队走过舞台时，严肃的才艺表演瞬间变成了一场彻底的“{MEANING_TAG}”！"
    ],
    "fling out": [
        "{SIDEKICK} got so excited that it started to {WORD_TAG} handfuls of glitter and {PROP} into the air!",
        "{SIDEKICK_CN}激动得忘乎所以，开始往半空中一把把“{MEANING_TAG}”亮片和{PROP_CN}！"
    ],
    "flounder": [
        "{SIDEKICK} tried to skate on melted butter and began to {WORD_TAG} wildly like a floppy pancake!",
        "{SIDEKICK_CN}试图在融化的黄油上溜冰，结果像张软趴趴的煎饼一样原地拼命“{MEANING_TAG}”！"
    ],
    "fluctuate": [
        "the lab thermometer readings continued to {WORD_TAG} every hour as cold coastal gusts rolled across the roof.",
        "随着海风一阵阵吹过屋顶，实验室温度计的读数每小时都在不断“{MEANING_TAG}”。"
    ],
    "forte": [
        "juggling five pineapples while humming a cartoon tune turned out to be {HERO}'s secret {WORD_TAG}!",
        "一边哼动画片主题曲一边杂耍五个大菠萝，居然是{HERO_CN}深藏不露的“{MEANING_TAG}”！"
    ],
    "foster": [
        "weekly robotics workshops were designed to {WORD_TAG} creative problem-solving and mutual respect among classmates.",
        "每周一次的机器人工作坊旨在同学们之间“{MEANING_TAG}”创造性解题能力与彼此尊重。"
    ],
    "futile": [
        "chasing a soap bubble with a giant broom was totally {WORD_TAG}, because it just bounced off {HERO}'s nose!",
        "拿着大扫帚追肥皂泡简直是白费力气的“{MEANING_TAG}”，因为它直接在{HERO_CN}鼻尖上弹飞了！"
    ],
    "garnish": [
        "{HERO} decided to {WORD_TAG} a giant bowl of glowing soup in {PLACE} with rainbow gummy worms and shiny paper stars!",
        "{HERO_CN}决定在{PLACE_CN}里用彩虹软糖虫和闪亮纸星星去“{MEANING_TAG}”那一大碗发光浓汤！"
    ],
    "get bogged down": [
        "we did not want to {WORD_TAG} in a giant puddle of sticky marshmallow goo right outside {PLACE}!",
        "我们可不想在{PLACE_CN}门口那摊黏糊糊的巨型棉花糖泥潭里“{MEANING_TAG}”！"
    ],
    "gigantic": [
        "a {WORD_TAG} rubber duck taller than the school bus squeezed right through the door of {PLACE}!",
        "一只比校车还高的“{MEANING_TAG}”橡皮鸭硬生生挤进了{PLACE_CN}的大门！"
    ],
    "graphic": [
        "{SIDEKICK} drew a super {WORD_TAG} comic on the wall showing a giant taco chasing our math teacher!",
        "{SIDEKICK_CN}在墙上画了一幅超级“{MEANING_TAG}”的漫画——一个巨型玉米卷正满街追着数学老师跑！"
    ],
    "grovel": [
        "in the stage play, the proud hero refused to {WORD_TAG} before the tyrant even when surrounded by guards.",
        "在舞台剧中，骄傲的英雄即便被卫兵团团围住，也绝不肯在暴君面前“{MEANING_TAG}”。"
    ],
    "grueling": [
        "climbing a hundred stairs made of bouncy jelly was a truly {WORD_TAG} workout for our tired legs!",
        "爬上一百级会弹跳的果冻楼梯，对我们发酸的双腿来说真是一场“{MEANING_TAG}”魔鬼训练！"
    ],
    "gruesome": [
        "someone opened a lunchbox from last year and saw a {WORD_TAG} green sandwich that actually hissed at us!",
        "有人打开一个去年的旧饭盒，里面那块“{MEANING_TAG}”的绿色三明治居然还冲我们哈气！"
    ],
    "guesstimate": [
        "{HERO} took a wild {WORD_TAG} and yelled that there were exactly nine million jellybeans inside {PROP}!",
        "{HERO_CN}胡乱做了个“{MEANING_TAG}”，大喊{PROP_CN}里正好装着九百万颗糖豆！"
    ],
    "handicraft": [
        "each stall at the autumn festival celebrated a delicate local {WORD_TAG} shaped patiently by skilled hands.",
        "秋日集市上的每个摊位都在展示由巧手耐心打磨而成的精美传统“{MEANING_TAG}”。"
    ],
    "harbinger": [
        "a single flying waffle spinning in circles was a sure {WORD_TAG} that weird magic was starting in {PLACE}!",
        "一片在半空打转的飞天华夫饼，绝对是{PLACE_CN}即将发生离奇魔法的明显“{MEANING_TAG}”！"
    ],
    "hasty generalization": [
        "{SIDEKICK} ate one sour grape and made a {WORD_TAG}, shouting that every purple thing in the universe is evil!",
        "{SIDEKICK_CN}只吃了一颗酸葡萄就犯了“{MEANING_TAG}”，大喊全宇宙所有紫色的东西都是坏蛋！"
    ],
    "havoc": [
        "a runaway lawnmower zipped through {PLACE} and caused total {WORD_TAG} with flying pillows everywhere!",
        "一台失控的割草机冲进{PLACE_CN}，枕头满天飞，造成了彻头彻尾的“{MEANING_TAG}”！"
    ],
    "hazard": [
        "a giant banana peel glowing in the dark was a major {WORD_TAG} right in the middle of {PLACE}!",
        "一块在黑暗中发着光的巨型香蕉皮横在{PLACE_CN}正中央，成了头号“{MEANING_TAG}”！"
    ],
    "hearth": [
        "we huddled around a glowing magic {WORD_TAG} where marshmallows toasted themselves and sang little songs.",
        "我们围坐在一个发光的魔法“{MEANING_TAG}”旁，棉花糖们居然自己烤熟还哼起了小曲。"
    ],
    "heartrending": [
        "{SIDEKICK} sang a {WORD_TAG} goodbye song to a cold slice of pizza until even the robots started crying!",
        "{SIDEKICK_CN}对着一片凉掉的披萨唱了一首“{MEANING_TAG}”的告别情歌，连机器人都听哭了！"
    ],
    "hilarious": [
        "the talent show host delivered a {WORD_TAG} impression of a sleepy robot that had the whole gym roaring with laughter.",
        "才艺表演主持人模仿打瞌睡机器人的桥段实在“{MEANING_TAG}”，逗得整个体育馆笑声震天。"
    ],
    "horrid": [
        "a {WORD_TAG} smell of burnt socks and fish ice cream drifted out from behind {PROP}!",
        "一阵烤焦袜子混着鱼味冰淇淋的“{MEANING_TAG}”怪味从{PROP_CN}后面飘了出来！"
    ],
    "hospitable": [
        "the purple alien was surprisingly {WORD_TAG}, welcoming us to {PLACE} with warm cocoa and fuzzy slippers!",
        "那只紫色外星人出奇地“{MEANING_TAG}”，端着热可可和毛绒拖鞋欢迎我们来到{PLACE_CN}！"
    ],
    "ignite": [
        "one bold question from the back row was enough to {WORD_TAG} an energetic discussion that lasted all afternoon.",
        "后排提出的一个大胆问题足以“{MEANING_TAG}”整整一下午热火朝天的讨论。"
    ],
    "implore": [
        "we dropped to our knees to {WORD_TAG} {HERO} not to press the giant shiny 'CHAOS' button!",
        "我们扑通一声跪下来“{MEANING_TAG}”{HERO_CN}千万别按那个闪闪发光的“大混乱”按钮！"
    ],
    "infamous": [
        "everyone knew the {WORD_TAG} story of the sneaky goat that ate the entire school band's sheet music!",
        "人人都听过那个“{MEANING_TAG}”的传说——有只鬼鬼祟祟的山羊一口气吃光了校乐队所有乐谱！"
    ],
    "innumerable": [
        "when we opened the locker in {PLACE}, {WORD_TAG} tiny paper airplanes zoomed out like a tornado!",
        "我们一打开{PLACE_CN}里的储物柜，“{MEANING_TAG}”迷你纸飞机像龙卷风一样呼啸着飞了出来！"
    ],
    "kernel": [
        "inside {SIDEKICK}'s goofy ten-minute speech about cheese, there was actually one smart {WORD_TAG} of truth!",
        "在{SIDEKICK_CN}长达十分钟的胡说八道芝士演讲里，居然藏着一颗机智的真相“{MEANING_TAG}”！"
    ],
    "lair": [
        "we tiptoed behind the giant washing machine and discovered the secret {WORD_TAG} of the sock-stealing monster!",
        "我们踮脚绕到巨型洗衣机后面，发现了偷袜子怪兽的秘密“{MEANING_TAG}”！"
    ],
    "lavish": [
        "{HERO} threw a {WORD_TAG} midnight party in {PLACE} with a chocolate fountain and ten dancing llamas!",
        "{HERO_CN}在{PLACE_CN}里办了一场超级“{MEANING_TAG}”的午夜派对，有巧克力喷泉和十只跳舞羊驼！"
    ],
    "lax": [
        "because the guard cat was super {WORD_TAG} and took naps all day, twenty ducks sneaked into {PLACE}!",
        "因为门卫大猫管得太“{MEANING_TAG}”了、整天呼呼大睡，二十只鸭子大摇大摆溜进了{PLACE_CN}！"
    ],
    "left": [
        "turning {WORD_TAG} past the singing refrigerator, we found a secret slide going straight into {PLACE}!",
        "绕过会唱歌的冰箱往“{MEANING_TAG}”一拐，我们发现了一条直通{PLACE_CN}的秘密滑梯！"
    ],
    "leisurely": [
        "while everyone screamed and ran, {HERO} took a {WORD_TAG} ride on a giant turtle holding {PROP}!",
        "就在大家尖叫着四处逃跑时，{HERO_CN}抱着{PROP_CN}骑在巨型乌龟背上来了一场“{MEANING_TAG}”慢游！"
    ],
    "lethargic": [
        "after eating five giant bowls of {PROP}, the fierce dragon turned totally {WORD_TAG} and snored on the rug!",
        "一口气吃下五大碗{PROP_CN}后，凶猛的巨龙彻底变得“{MEANING_TAG}”，趴在地毯上呼呼大睡！"
    ],
    "lionize": [
        "the crowd began to {WORD_TAG} a tiny puppy simply because it caught a flying pancake in mid-air!",
        "全场观众疯狂“{MEANING_TAG}”一只小奶狗，仅仅因为它在半空中精准接住了一张飞天煎饼！"
    ],
    "magnitude": [
        "standing at the base of the cliff, the hikers truly understood the {WORD_TAG} of the mountain range ahead.",
        "站在峭壁脚下，徒步者们才真正体会到眼前山脉的惊人“{MEANING_TAG}”。"
    ],
    "make a clean breast of": [
        "with chocolate all over its face, {SIDEKICK} finally decided to {WORD_TAG} eating {PROP}!",
        "{SIDEKICK_CN}满脸沾着巧克力，终于决定老老实实“{MEANING_TAG}”，承认自己偷吃了{PROP_CN}！"
    ],
    "malady": [
        "the funny doctor said {SIDEKICK} caught a weird {WORD_TAG} that made it speak only in rhyme!",
        "怪医生说{SIDEKICK_CN}得了一种离奇的“{MEANING_TAG}”，害得它张嘴只能说押韵的打油诗！"
    ],
    "mar": [
        "a giant splat of purple jam flew across {PLACE} and threatened to {WORD_TAG} our shiny trophy!",
        "一大坨紫色果酱横穿{PLACE_CN}飞了过来，差点“{MEANING_TAG}”我们闪亮的奖杯！"
    ],
    "mass merchandiser": [
        "a giant space {WORD_TAG} parked outside {PLACE}, selling one million glow-in-the-dark toothbrushes on sale!",
        "一家巨型太空“{MEANING_TAG}”停在{PLACE_CN}外头，正在大甩卖一百万支夜光牙刷！"
    ],
    "massive": [
        "after the heavy rainstorm, a {WORD_TAG} fallen cedar trunk temporarily blocked the wooden footbridge.",
        "暴雨过后，一棵倒下的“{MEANING_TAG}”雪松树干暂时堵住了木头人行桥。"
    ],
    "maternal": [
        "every afternoon, the mother duck guided her ducklings across the pond with unmistakable {WORD_TAG} care.",
        "每天下午，鸭妈妈带着小鸭子游过池塘，举手投足尽显无比温柔的“{MEANING_TAG}”呵护。"
    ],
    "melancholy": [
        "a funny wave of {WORD_TAG} hit {SIDEKICK} when its favorite floating balloon drifted up to the moon.",
        "看着最爱的气球一路飘向月球，{SIDEKICK_CN}突然涌起一阵搞笑的“{MEANING_TAG}”。"
    ],
    "mellifluous": [
        "to everyone's shock, the grumpy giant toad sang in a sweet, {WORD_TAG} voice like an opera star!",
        "令所有人惊掉下巴的是，那只暴躁巨型蟾蜍竟然唱出了歌剧明星般甜美“{MEANING_TAG}”的歌声！"
    ],
    "mellow": [
        "after eating three magic pickles, the roaring monster turned super {WORD_TAG} and started hugging {PROP}!",
        "吃下三根魔法酸黄瓜后，咆哮的怪兽瞬间变得超级“{MEANING_TAG}”，抱住{PROP_CN}温柔蹭了起来！"
    ],
    "meticulously": [
        "a tiny mouse with glasses {WORD_TAG} stacked fifty tiny cheese cubes into a tower inside {PLACE}!",
        "一只戴眼镜的小老鼠在{PLACE_CN}里“{MEANING_TAG}”把五十块迷你芝士丁叠成了一座高塔！"
    ],
    "misdemeanor": [
        "the cat police said juggling tomatoes in {PLACE} was only a tiny {WORD_TAG}, not a big crime!",
        "猫咪警察说在{PLACE_CN}里抛番茄玩只算轻微的“{MEANING_TAG}”，不算什么大罪！"
    ],
    "mollycoddle": [
        "a grumpy dragon tried to {WORD_TAG} its pet hamster by giving it {PROP} and a tiny golden fan every five seconds!",
        "一只爱生气的巨龙拼命“{MEANING_TAG}”它的宠物仓鼠，每五秒钟就递上{PROP_CN}和一把迷你小金扇！"
    ],
    "morbid": [
        "{SIDEKICK} had a weird, {WORD_TAG} habit of naming every spider in {PLACE} after famous kings!",
        "{SIDEKICK_CN}有个古怪又“{MEANING_TAG}”的癖好——总爱用历史名王的名字给{PLACE_CN}里的每只蜘蛛起名！"
    ],
    "mull": [
        "{HERO} sat upside down in a beanbag chair to {WORD_TAG} over whether to trade {PROP} for a flying pig.",
        "{HERO_CN}倒挂在懒人沙发里仔细“{MEANING_TAG}”，纠结要不要拿{PROP_CN}去换一头会飞的小猪。"
    ],
    "narrative": [
        "nobody believed our wild {WORD_TAG} until a glowing alien duck walked right behind us and waved!",
        "起初没人相信我们离谱的“{MEANING_TAG}”，直到一只发光的外星鸭子从我们身后走过还挥了挥翅膀！"
    ],
    "nautical mile": [
        "our giant bathtub boat floated one whole {WORD_TAG} across the indoor soup sea in {PLACE}!",
        "我们的巨型浴缸小船在{PLACE_CN}的室内浓汤大海里整整漂了一“{MEANING_TAG}”！"
    ],
    "nepotism": [
        "everyone laughed at the obvious {WORD_TAG} when {HERO} gave the 'Best Dancer' prize to its own pet hamster!",
        "{HERO_CN}把“最佳舞者奖”直接颁给了自家宠物仓鼠，大家都被这种明目张胆的“{MEANING_TAG}”逗笑了！"
    ],
    "nomadic": [
        "a silly {WORD_TAG} tribe of walking armchairs kept moving from room to room across {PLACE}!",
        "一群搞笑的“{MEANING_TAG}”会走路扶手椅部落，在{PLACE_CN}里不停地从一个房间搬家到另一个房间！"
    ],
    "non-sequitur": [
        "when asked who broke the lamp, {SIDEKICK} blurted out a total {WORD_TAG}: 'Bananas wear pajamas on Tuesdays!'",
        "被问到谁打碎了台灯时，{SIDEKICK_CN}脱口而出一个彻底的“{MEANING_TAG}”：“香蕉星期二穿睡衣！”"
    ],
    "notorious": [
        "a {WORD_TAG} raccoon wearing a tiny cape was famous all over {PLACE} for stealing homework and leaving pickles!",
        "一只披着小斗篷、在{PLACE_CN}里“{MEANING_TAG}”的浣熊专门偷作业本，还会原地留下一根酸黄瓜！"
    ],
    "of one's own accord": [
        "nobody even asked, yet the guilty toaster walked into {PLACE} {WORD_TAG} and returned ten socks!",
        "根本没人催它，那台心虚的烤面包机竟然“{MEANING_TAG}”走进{PLACE_CN}，交出了十只袜子！"
    ],
    "on the warpath": [
        "after someone hid its favorite spoon, {HERO} went totally {WORD_TAG}, stomping around {PLACE} like Godzilla!",
        "有人藏起它最爱的汤勺后，{HERO_CN}彻底“{MEANING_TAG}”，像哥斯拉一样在{PLACE_CN}里怒气冲冲地踏步！"
    ],
    "ordeal": [
        "getting stuck inside a giant bouncy castle with three angry geese was a truly funny {WORD_TAG}!",
        "和三只暴躁大鹅一起被困在巨型充气城堡里，真是一场让人哭笑不得的“{MEANING_TAG}”！"
    ],
    "overbearing": [
        "a tiny bossy chihuahua acted so {WORD_TAG} that even the giant T-Rex obeyed its orders in {PLACE}!",
        "一只霸道的小吉娃娃表现得太“{MEANING_TAG}”了，连巨型霸王龙在{PLACE_CN}里都乖乖听它指挥！"
    ],
    "overture": [
        "as a friendly {WORD_TAG}, the alien offered {HERO} a shiny blue cupcake that glowed like a flashlight!",
        "作为友好的“{MEANING_TAG}”，外星人递给{HERO_CN}一个像手电筒一样发着蓝光的杯子蛋糕！"
    ],
    "pact": [
        "{HERO} and {SIDEKICK} made a pinky-promise {WORD_TAG} never to wake the snoring bear in {PLACE}!",
        "{HERO_CN}和{SIDEKICK_CN}拉钩立下“{MEANING_TAG}”，发誓绝不吵醒{PLACE_CN}里打呼噜的大熊！"
    ],
    "pall": [
        "sudden storm clouds cast a dark {WORD_TAG} over the harbor just as the afternoon sailing race was about to begin.",
        "下午帆船赛即将鸣枪之际，突如其来的乌云给海港蒙上了一层厚重的“{MEANING_TAG}”。"
    ],
    "pamper": [
        "we watched ten tiny robots {WORD_TAG} a spoiled fat cat with warm towels and endless {PROP}!",
        "我们亲眼看见十个小机器人用热毛巾和源源不断的{PROP_CN}拼命“{MEANING_TAG}”一只被宠坏的大胖猫！"
    ],
    "parasite": [
        "a sneaky little gremlin clung to {HERO}'s backpack like a {WORD_TAG}, eating snacks without doing any work!",
        "一只鬼鬼祟祟的小精灵像“{MEANING_TAG}”一样死死扒在{HERO_CN}书包上，只蹭零食绝不干活！"
    ],
    "parch": [
        "eating a mountain of super salty crackers started to {WORD_TAG} {SIDEKICK}'s throat until it croaked like a frog!",
        "狂炫了一座超咸饼干山后，{SIDEKICK_CN}的嗓子被彻底“{MEANING_TAG}”，发出了青蛙般的呱呱声！"
    ],
    "pawn shop": [
        "{SIDEKICK} ran into a glowing midnight {WORD_TAG} and tried to trade a smelly shoe for {PROP}!",
        "{SIDEKICK_CN}冲进一家发光的午夜“{MEANING_TAG}”，试图拿一只臭鞋去换{PROP_CN}！"
    ],
    "persist": [
        "even when rainbow rain poured inside {PLACE}, {HERO} chose to {WORD_TAG} and finish the crazy treasure hunt!",
        "就算{PLACE_CN}里下起了彩虹大雨，{HERO_CN}依然决定“{MEANING_TAG}”完成这场离奇寻宝！"
    ],
    "pester": [
        "a tiny talking fly followed {HERO} everywhere to {WORD_TAG} it with silly knock-knock jokes!",
        "一只会说话的小苍蝇寸步不离跟着{HERO_CN}，不停拿冷笑话“{MEANING_TAG}”它！"
    ],
    "piecemeal": [
        "we rebuilt the exploded robot {WORD_TAG}, accidentally putting a teapot where its left ear should be!",
        "我们“{MEANING_TAG}”重新拼装那台炸开的机器人，一不小心把茶壶装在了它左耳朵的位置！"
    ],
    "pontificate": [
        "a pompous frog wearing a tiny crown started to {WORD_TAG} for twenty minutes about why mud is delicious!",
        "一只戴迷你皇冠的傲慢青蛙站在桌子上，装模作样地“{MEANING_TAG}”了二十分钟泥巴为什么美味！"
    ],
    "prescribed": [
        "the silly robot nurse {WORD_TAG} three giggles and one giant bowl of {PROP} as our magic medicine!",
        "搞笑的机器人护士给我们“{MEANING_TAG}”了神奇药方：大笑三声，再配一大碗{PROP_CN}！"
    ],
    "puny": [
        "next to the giant moose in {PLACE}, the shouting monster looked so {WORD_TAG} it could fit in a teacup!",
        "站在{PLACE_CN}里那头巨型驼鹿旁边，狂吼的小怪兽显得超级“{MEANING_TAG}”，小得都能塞进茶杯里！"
    ],
    "quest": [
        "{HERO} grabbed a broomstick and began a wild {WORD_TAG} across {PLACE} to rescue the missing golden donut!",
        "{HERO_CN}抓起一把扫帚，在{PLACE_CN}里踏上了拯救失踪黄金甜甜圈的离奇“{MEANING_TAG}”！"
    ],
    "quibble": [
        "while the floor was turning into lava-flavored jelly, {SIDEKICK} stopped to {WORD_TAG} over who got the bigger spoon!",
        "地板都快变成岩浆味果冻了，{SIDEKICK_CN}居然停下来为了谁的勺子更大而“{MEANING_TAG}”！"
    ],
    "random": [
        "{HERO} pressed a {WORD_TAG} red button, and suddenly it rained squeaky rubber ducks inside {PLACE}!",
        "{HERO_CN}顺手按了一个“{MEANING_TAG}”红按钮，{PLACE_CN}里立刻下起了惨叫橡皮鸭大雨！"
    ],
    "rant": [
        "{SIDEKICK} stood on a trash can and started to {WORD_TAG} wildly because its ice cream cone had no sprinkles!",
        "{SIDEKICK_CN}踩在垃圾桶上疯狂“{MEANING_TAG}”，只因为它的冰淇淋蛋筒上没撒彩色糖针！"
    ],
    "ratify": [
        "all fifty talking pigeons stamped their tiny feet in cheese to {WORD_TAG} the new 'No Homework on Fridays' law!",
        "五十只会说话的鸽子把小爪子沾满芝士按在纸上，正式“{MEANING_TAG}”了“周五零作业”新法！"
    ],
    "rationing": [
        "with only one giant pizza left in {PLACE}, {HERO} started strict {WORD_TAG}—one tiny crumb per monster!",
        "{PLACE_CN}里只剩最后一张大披萨了，{HERO_CN}只好实行严格“{MEANING_TAG}”——每只怪兽分一丁点面包屑！"
    ],
    "red herring": [
        "the glowing purple footprint turned out to be a sneaky {WORD_TAG} planted by a giggling duck!",
        "地上那个发光的紫色脚印原来是只偷笑的鸭子故意留下的“{MEANING_TAG}”！"
    ],
    "redouble": [
        "hearing the giant alarm clock tick faster, we had to {WORD_TAG} our speed and sprint out of {PLACE}!",
        "听见巨型闹钟滴答声越来越快，我们只好“{MEANING_TAG}”速度，拼命冲出{PLACE_CN}！"
    ],
    "regal": [
        "a fat orange tabby walked into {PLACE} wearing a sparkling cape, looking super proud and {WORD_TAG}!",
        "一只胖橘猫披着闪亮披风踱步走进{PLACE_CN}，那架势骄傲又“{MEANING_TAG}”！"
    ],
    "reinforce": [
        "we used giant waffles and duct tape to {WORD_TAG} our pillow fort before the meatball storm hit!",
        "在肉丸风暴袭来之前，我们用巨型华夫饼和胶带拼命“{MEANING_TAG}”我们的枕头堡垒！"
    ],
    "reputable": [
        "the school newspaper double-checked every quote against two {WORD_TAG} public archives before going to print.",
        "校报在付印前，特意对照两家“{MEANING_TAG}”公共档案馆逐一核实了每一处引文。"
    ],
    "resourceful": [
        "our {WORD_TAG} friend turned two lunch trays and {PROP} into a working hoverboard in ten seconds!",
        "我们超“{MEANING_TAG}”的小伙伴仅用十秒钟，就把两个餐盘和{PROP_CN}改造成了悬浮滑板！"
    ],
    "revere": [
        "townspeople still {WORD_TAG} the quiet botanist whose careful seed bank saved the valley's native orchards.",
        "镇上的居民至今仍深深“{MEANING_TAG}”那位默默无闻的植物学家，是他精心保存的种子库拯救了山谷果园。"
    ],
    "rife": [
        "rumors were {WORD_TAG} around {PLACE} that the school flagpole turns into a giant candy cane at midnight!",
        "{PLACE_CN}里关于“学校旗杆半夜会变成巨型拐杖糖”的离奇传闻四处“{MEANING_TAG}”！"
    ],
    "right": [
        "we jumped {WORD_TAG} over a sleeping hippo and landed softly on a giant pile of {PROP}!",
        "我们往“{MEANING_TAG}”一跃跳过一头打呼噜的河马，稳稳落在一大堆{PROP_CN}上！"
    ],
    "saga": [
        "gathered around the lantern, the cousins listened to Grandfather's unforgettable {WORD_TAG} of crossing the snowy pass.",
        "围坐在灯笼旁，堂兄妹们听着爷爷讲述那段翻越雪山隘口、令人难忘的长篇“{MEANING_TAG}”。"
    ],
    "scrimp": [
        "{SIDEKICK} tried to {WORD_TAG} on snacks all week just so it could buy a tiny jetpack for its pet turtle!",
        "{SIDEKICK_CN}整整一周在零食上拼命“{MEANING_TAG}”，只为了给自家宠物乌龟买个迷你喷气背包！"
    ],
    "seclusion": [
        "a shy wizard hid in total {WORD_TAG} inside a giant empty cereal box in the corner of {PLACE}.",
        "一位害羞的魔法师躲在{PLACE_CN}角落一个巨型空麦片盒里，享受彻底的“{MEANING_TAG}”。"
    ],
    "see the punishment through": [
        "caught painting mustaches on every clock, {SIDEKICK} had to {WORD_TAG} by washing a hundred sticky spoons!",
        "给每面挂钟画小胡子被当场抓包后，{SIDEKICK_CN}只好乖乖“{MEANING_TAG}”，洗完一百把黏糊糊的汤勺！"
    ],
    "shirk": [
        "whenever it was time to clean up {PROP}, {SIDEKICK} tried to {WORD_TAG} its duty by pretending to be a lamp!",
        "每次轮到收拾{PROP_CN}，{SIDEKICK_CN}就假装自己是一盏台灯，企图“{MEANING_TAG}”干活！"
    ],
    "single out": [
        "a giant glowing spotlight dropped from the roof to {WORD_TAG} {HERO} as the surprise karaoke champion!",
        "天花板上射下一束巨型聚光灯，一眼就“{MEANING_TAG}”了{HERO_CN}当今晚的惊喜K歌冠军！"
    ],
    "sophisticated": [
        "a penguin in a tiny bow tie acted super {WORD_TAG} while sipping fizzy soda with its pinky up!",
        "一只系着小领结的企鹅翘着兰花指喝汽水，装出一副超级“{MEANING_TAG}”的优雅模样！"
    ],
    "spare no trouble to": [
        "{HERO} decided to {WORD_TAG} build a giant cheese trap and catch the giggling sock thief in {PLACE}!",
        "{HERO_CN}决定“{MEANING_TAG}”搭一个巨型芝士陷阱，抓住{PLACE_CN}里那个偷笑的袜子大盗！"
    ],
    "speak up for": [
        "when the bossy toaster blamed a tiny muffin, {HERO} stepped forward to {WORD_TAG} the innocent cake!",
        "霸道的烤面包机冤枉小马芬蛋糕时，{HERO_CN}挺身而出，大声“{MEANING_TAG}”这块无辜的小蛋糕！"
    ],
    "stalemate": [
        "the staring contest between {HERO} and a giant owl reached a total {WORD_TAG} because neither one blinked!",
        "{HERO_CN}和巨型猫头鹰的瞪眼大赛陷入了彻底的“{MEANING_TAG}”，因为俩人谁也不肯眨眼！"
    ],
    "status": [
        "wearing a shiny plastic crown gave {SIDEKICK} instant celebrity {WORD_TAG} among all the ducks in {PLACE}!",
        "头顶一顶闪亮塑料皇冠，瞬间让{SIDEKICK_CN}在{PLACE_CN}的鸭子群里获得了明星般的“{MEANING_TAG}”！"
    ],
    "stifle": [
        "we bit our lips trying to {WORD_TAG} our loud giggles when {HERO}'s hat suddenly sneezed!",
        "{HERO_CN}头上的帽子突然自己打了个大喷嚏，我们咬紧嘴唇拼命“{MEANING_TAG}”快憋不住的大笑！"
    ],
    "stodgy": [
        "fresh student artwork turned the once {WORD_TAG} hallway into a lively gallery filled with color and ideas.",
        "同学们的创意画作让曾经略显“{MEANING_TAG}”的走廊焕然一新，变成充满色彩与灵感的画廊。"
    ],
    "strawman argument": [
        "when we asked for less homework, {SIDEKICK} used a {WORD_TAG}, yelling 'So you want to throw all books into space?!'",
        "我们只是想少点作业，{SIDEKICK_CN}却使出“{MEANING_TAG}”，大喊“所以你们想把所有书都扔进太空吗？！”"
    ],
    "surplus": [
        "a magic machine glitched in {PLACE} and created a wild {WORD_TAG} of three thousand squeaky rubber ducks!",
        "{PLACE_CN}里的魔法机器出了故障，一口气制造出三千只惨叫橡皮鸭的离谱“{MEANING_TAG}”！"
    ],
    "timidity": [
        "even though the purple bear was huge, it showed funny {WORD_TAG} and hid behind {HERO} when a tiny mouse squeaked!",
        "虽然紫毛大熊体型巨大，却露出搞笑的“{MEANING_TAG}”，小老鼠一吱吱叫它就躲到了{HERO_CN}身后！"
    ],
    "touch and go": [
        "balancing ten bowls of soup on one skateboard was super {WORD_TAG}, wobbling wildly all across {PLACE}!",
        "踩着一块滑板端着十碗汤在{PLACE_CN}里左摇右晃，场面简直惊险到“{MEANING_TAG}”！"
    ],
    "trifle with": [
        "a neon sign warned us never to {WORD_TAG} the grumpy fridge, or it would freeze our shoes solid!",
        "一块霓虹灯牌警告我们千万别“{MEANING_TAG}”那台暴躁冰箱，否则它会把我们的鞋冻成冰坨！"
    ],
    "turmoil": [
        "total {WORD_TAG} broke out inside {PLACE} when {PROP} suddenly began floating up to the ceiling!",
        "当{PROP_CN}突然漂浮着飞向天花板时，整个{PLACE_CN}瞬间爆发了彻底的“{MEANING_TAG}”！"
    ],
    "up": [
        "the glowing elevator shot straight {WORD_TAG} through the roof of {PLACE} like a giant soda rocket!",
        "发光电梯像一枚巨型汽水火箭一样，笔直向“{MEANING_TAG}”冲破了{PLACE_CN}的屋顶！"
    ],
    "upbraid": [
        "an angry granny duck waddled over to {WORD_TAG} {SIDEKICK} for tracking mud all over {PROP}!",
        "一只暴躁的鸭奶奶摇摇摆摆走过来，狠狠“{MEANING_TAG}”了把泥巴踩满{PROP_CN}的{SIDEKICK_CN}！"
    ],
    "veto": [
        "{HERO} slammed a giant red rubber stamp down to {WORD_TAG} the crazy plan of putting anchovies in milkshakes!",
        "{HERO_CN}啪地拍下巨型红印章，当场“{MEANING_TAG}”了往奶昔里加咸鱼的疯狂提议！"
    ],
    "vindictive": [
        "a {WORD_TAG} squirrel remembered who took its acorn and dropped twenty pine cones right onto {SIDEKICK}'s head!",
        "一只超级“{MEANING_TAG}”的松鼠记仇谁拿了它的橡果，从树上朝{SIDEKICK_CN}脑袋扔了二十个松果！"
    ],
    "visual display": [
        "the sky inside {PLACE} lit up with a wild {WORD_TAG} of neon dancing tacos and fireworks!",
        "{PLACE_CN}的半空中亮起了一场疯狂的霓虹跳舞玉米卷烟花“{MEANING_TAG}”！"
    ],
    "vital": [
        "holding onto {PROP} was super {WORD_TAG}—without it, we would float all the way to Mars!",
        "死死抱紧{PROP_CN}简直太“{MEANING_TAG}”了——没了它，我们就会一路飘到火星上去！"
    ],
    "voracity": [
        "a tiny fluffy hamster ate a sandwich three times its own size with scary {WORD_TAG}!",
        "一只毛茸茸的小仓鼠以惊人的“{MEANING_TAG}”，一口气吞下了比自己大三倍的三明治！"
    ],
    "ware": [
        "a friendly goblin opened its giant coat in {PLACE} to show off weird glowing {WORD_TAG} like invisible socks!",
        "一只友好的小哥布林在{PLACE_CN}里敞开大衣，炫耀它那些奇怪发光的“{MEANING_TAG}”，比如隐形袜子！"
    ],
    "well-meaning": [
        "a {WORD_TAG} robot tried to help {HERO} get ready for school, but accidentally poured orange juice into its shoes!",
        "一个“{MEANING_TAG}”的机器人想帮{HERO_CN}准备上学，却好心办坏事，把橙汁倒进了它的鞋里！"
    ],
    "wild guess": [
        "when the magic door asked for a secret password, {HERO} took a {WORD_TAG} and yelled 'CHEESY WAFFLES!'—and it opened!",
        "魔法大门要口令时，{HERO_CN}随口来了个“{MEANING_TAG}”，大喊一声“芝士华夫饼！”——门居然真开了！"
    ],
    "wilt": [
        "the giant talking sunflowers in {PLACE} started to {WORD_TAG} dramatically whenever someone told a bad pun!",
        "只要有人讲冷笑话，{PLACE_CN}里那些会说话的巨型向日葵就会戏精般地瞬间“{MEANING_TAG}”！"
    ],
    "with the highest intensity": [
        "the hamster DJ cranked up the disco music {WORD_TAG} until every chair in {PLACE} started jumping!",
        "仓鼠DJ把迪斯科音乐开到“{MEANING_TAG}”，震得{PLACE_CN}里每把椅子都跟着蹦了起来！"
    ],
    "yellow-page": [
        "{HERO} flipped through a giant glowing space {WORD_TAG} book to call an emergency alien plumber!",
        "{HERO_CN}翻开一本巨型发光太空“{MEANING_TAG}”，紧急呼叫外星水管工来救场！"
    ],
    "zenith": [
        "the crazy party reached its {WORD_TAG} when a giant cake exploded into flying confetti and {PROP}!",
        "当一块巨型蛋糕炸出漫天彩纸和{PROP_CN}时，这场离奇派对彻底达到了“{MEANING_TAG}”！"
    ],
    "zero in on": [
        "using giant cardboard binoculars, {HERO} managed to {WORD_TAG} the runaway sandwich hiding behind {PROP}!",
        "{HERO_CN}举起巨型纸板望远镜，一眼就“{MEANING_TAG}”了躲在{PROP_CN}后面逃跑的三明治！"
    ]
};

    const DEFAULT_FALLBACK_BEATS = [
        [
            "right in the middle of {PLACE}, {HERO} shouted '{WORD_TAG}' while juggling {PROP}!",
            "就在{PLACE_CN}正中央，{HERO_CN}一边杂耍{PROP_CN}一边大喊着“{MEANING_TAG}”！"
        ],
        [
            "{SIDEKICK} tried to explain {WORD_TAG} to a confused duck holding {PROP}!",
            "{SIDEKICK_CN}正努力向一只抱着{PROP_CN}的懵圈鸭子解释什么叫“{MEANING_TAG}”！"
        ],
        [
            "a giant neon sign flashed {WORD_TAG} across {PLACE} as {PROP} started bouncing!",
            "{PROP_CN}开始乱蹦时，一块巨型霓虹牌在{PLACE_CN}里疯狂闪烁着“{MEANING_TAG}”！"
        ]
    ];

    const EXTRA_TWIST_INTROS = [
        ["Wait—it got even weirder! ", "等等——事情变得更离谱了！"],
        ["Plot twist! ", "离奇反转来了！"],
        ["You won't believe this next part: ", "你绝对不敢相信接下来这一幕："],
        ["Then the craziest thing happened: ", "紧接着最离奇的事情发生了："],
        ["Out of nowhere, everything went bananas: ", "莫名其妙地，全场瞬间彻底疯了："]
    ];

    function escHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function capFirst(str) {
        const s = String(str || '').trim();
        return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
    }

    function shuffleCopy(arr) {
        const out = arr.slice();
        for (let i = out.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [out[i], out[j]] = [out[j], out[i]];
        }
        return out;
    }

    let _lastAutoThemeId = '';
    function pickTheme(themeId) {
        if (themeId) {
            const found = STORY_THEMES.find(t => t.id === themeId);
            if (found) return found;
        }
        const pool = STORY_THEMES.filter(t => t.id !== _lastAutoThemeId);
        const chosen = pool[Math.floor(Math.random() * pool.length)] || STORY_THEMES[0];
        _lastAutoThemeId = chosen.id;
        return chosen;
    }

    function buildBeat(wordItem, theme, idx, useConnector, seedOffset = 0) {
        const word = String(wordItem.word || '').trim();
        const meaning = String(wordItem.meaning || '').trim();
        const shortM = meaning.split(/[；;]/)[0].trim() || meaning;
        const key = word.toLowerCase();

        const aIdx = (idx + seedOffset) % theme.actors.length;
        const sIdx = (idx + seedOffset * 2) % theme.sidekicks.length;
        const pIdx = (idx + seedOffset * 3) % theme.props.length;
        const plIdx = (idx + seedOffset) % theme.places.length;

        const [heroEn, heroCn] = theme.actors[aIdx];
        const [sideEn, sideCn] = theme.sidekicks[sIdx];
        const [propEn, propCn] = theme.props[pIdx];
        const [placeEn, placeCn] = theme.places[plIdx];

        const [tplEn, tplCn] = WORD_STORY_BEATS[key] || DEFAULT_FALLBACK_BEATS[(idx + seedOffset) % DEFAULT_FALLBACK_BEATS.length];

        const repEn = tplEn
            .replace(/\{HERO\}/g, heroEn)
            .replace(/\{SIDEKICK\}/g, sideEn)
            .replace(/\{PROP\}/g, propEn)
            .replace(/\{PLACE\}/g, placeEn);

        const repCn = tplCn
            .replace(/\{HERO_CN\}/g, heroCn)
            .replace(/\{SIDEKICK_CN\}/g, sideCn)
            .replace(/\{PROP_CN\}/g, propCn)
            .replace(/\{PLACE_CN\}/g, placeCn);

        let connEn = '';
        let connCn = '';
        if (useConnector && theme.connectors && theme.connectors.length) {
            const [ce, cc] = theme.connectors[(idx + seedOffset) % theme.connectors.length];
            connEn = ce;
            connCn = cc;
        }

        let plainEn = (connEn + repEn).replace('{WORD_TAG}', `${word} (${shortM})`);
        if (!connEn) plainEn = capFirst(plainEn);
        const plainCn = (connCn + repCn).replace('{MEANING_TAG}', shortM);

        const wordHtml = `<span class="story-word-highlight"><strong>${escHtml(word)}</strong> (${escHtml(shortM)})</span>`;
        const meaningHtml = `<span class="story-cn-highlight">${escHtml(shortM)}</span>`;

        let htmlEnBase = escHtml(connEn + repEn);
        if (!connEn && htmlEnBase) htmlEnBase = htmlEnBase.charAt(0).toUpperCase() + htmlEnBase.slice(1);
        const htmlEn = htmlEnBase.replace(escHtml('{WORD_TAG}'), wordHtml);
        const htmlCn = escHtml(connCn + repCn).replace(escHtml('{MEANING_TAG}'), meaningHtml);

        return { word, en: plainEn, cn: plainCn, html_en: htmlEn, html_cn: htmlCn };
    }

    let _remixCounter = 0;

    const StoryStudio = {
        THEMES: STORY_THEMES.map(t => ({ id: t.id, label: t.label, title: t.title })),

        generateCurated(errorWords, themeId = null, opts = {}) {
            const seen = new Set();
            let uniqueWords = [];
            for (const item of (errorWords || [])) {
                const w = String(item.word || '').trim();
                const m = String(item.meaning || '').trim();
                if (w && !seen.has(w.toLowerCase())) {
                    seen.add(w.toLowerCase());
                    uniqueWords.push({ word: w, meaning: m });
                }
            }

            const isRemix = Boolean(opts && opts.remix);
            let theme = pickTheme(themeId);
            let seedOffset = 0;

            if (isRemix) {
                _remixCounter += 1;
                seedOffset = _remixCounter + Math.floor(Math.random() * 5) + 1;
                if (opts.rotateTheme) {
                    const others = STORY_THEMES.filter(t => t.id !== theme.id);
                    theme = others[_remixCounter % others.length] || theme;
                }
                uniqueWords = shuffleCopy(uniqueWords);
            }

            const paragraphs = [{
                en: theme.intro_en,
                cn: theme.intro_cn,
                html_en: escHtml(theme.intro_en),
                html_cn: escHtml(theme.intro_cn),
                words_used: []
            }];

            const beats = uniqueWords.map((w, i) => buildBeat(w, theme, i, i % 2 === 1, seedOffset));
            for (let i = 0; i < beats.length; i += 2) {
                const chunk = beats.slice(i, i + 2);
                let prefixEn = '';
                let prefixCn = '';
                if (isRemix && i === 2) {
                    const [te, tc] = EXTRA_TWIST_INTROS[(seedOffset + i) % EXTRA_TWIST_INTROS.length];
                    prefixEn = te;
                    prefixCn = tc;
                }
                paragraphs.push({
                    en: prefixEn + chunk.map(b => b.en).join(' '),
                    cn: prefixCn + chunk.map(b => b.cn).join(''),
                    html_en: escHtml(prefixEn) + chunk.map(b => b.html_en).join(' '),
                    html_cn: escHtml(prefixCn) + chunk.map(b => b.html_cn).join(''),
                    words_used: chunk.map(b => b.word)
                });
            }

            paragraphs.push({
                en: theme.ending_en,
                cn: theme.ending_cn,
                html_en: escHtml(theme.ending_en),
                html_cn: escHtml(theme.ending_cn),
                words_used: []
            });

            return {
                title: isRemix ? `${theme.title} · 离奇脑洞版 #${_remixCounter}` : theme.title,
                theme_id: theme.id,
                themes: STORY_THEMES.map(t => ({ id: t.id, label: t.label, title: t.title })),
                engine: isRemix ? 'bizarre_remix' : 'bizarre_instant',
                engine_label: isRemix
                    ? `离奇脑洞即时改写 #${_remixCounter} · 0秒生成 · 浅显易懂英文`
                    : '离奇脑洞记忆引擎 · 0秒生成 · 浅显易懂英文',
                paragraphs,
                words: uniqueWords
            };
        },

        // Zero-download instant bizarre remix (replaces slow 350MB Qwen download!)
        async generateWithLocalAI(errorWords, themeId = null, onProgress = null) {
            if (typeof onProgress === 'function') {
                onProgress({ pct: 100, text: '离奇脑洞引擎即时生成完成（无需下载 350MB 模型）' });
            }
            return this.generateCurated(errorWords, themeId, { remix: true, rotateTheme: false });
        }
    };

    window.StoryStudio = StoryStudio;

    // Unified, Cross-Browser Story Speech Controller (Play / Pause / Resume / Stop)
    // Uses sentence chunking to avoid Chrome/Edge's 15s speechSynthesis stall bug.
    const StorySpeech = {
        state: 'idle', // 'idle' | 'playing' | 'paused'
        activeOwner: null, // 'quiz' | 'studio'
        chunks: [],
        chunkIdx: 0,
        sessionToken: 0,

        _splitSentences(text) {
            const clean = String(text || '').replace(/\s+/g, ' ').trim();
            if (!clean) return [];
            const parts = clean.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [clean];
            return parts.map(s => s.trim()).filter(Boolean);
        },

        _syncButtons() {
            const configs = [
                { owner: 'quiz', playId: 'btnSpeakStory', stopId: 'btnStopStory' },
                { owner: 'studio', playId: 'btnStudioSpeak', stopId: 'btnStudioStop' },
            ];
            for (const cfg of configs) {
                const btnPlay = document.getElementById(cfg.playId);
                const btnStop = document.getElementById(cfg.stopId);
                const isThis = this.activeOwner === cfg.owner && this.state !== 'idle';
                if (btnPlay) {
                    if (isThis && this.state === 'playing') {
                        btnPlay.innerHTML = '<i class="fa-solid fa-pause"></i> 暂停朗读';
                        btnPlay.classList.add('is-speaking');
                    } else if (isThis && this.state === 'paused') {
                        btnPlay.innerHTML = '<i class="fa-solid fa-play"></i> 继续朗读';
                        btnPlay.classList.add('is-speaking');
                    } else {
                        btnPlay.innerHTML = '<i class="fa-solid fa-volume-high"></i> 朗读英文';
                        btnPlay.classList.remove('is-speaking');
                    }
                }
                if (btnStop) {
                    btnStop.style.display = isThis ? 'inline-flex' : 'none';
                }
            }
        },

        _speakNextChunk(token) {
            if (token !== this.sessionToken || this.state !== 'playing') return;
            if (this.chunkIdx >= this.chunks.length) {
                this.state = 'idle';
                this.activeOwner = null;
                this._syncButtons();
                return;
            }
            const u = new SpeechSynthesisUtterance(this.chunks[this.chunkIdx]);
            u.lang = 'en-US';
            u.rate = 0.94;
            u.onend = () => {
                if (token !== this.sessionToken || this.state !== 'playing') return;
                this.chunkIdx += 1;
                this._speakNextChunk(token);
            };
            u.onerror = () => {
                if (token !== this.sessionToken) return;
                if (this.state === 'playing') {
                    this.state = 'idle';
                    this.activeOwner = null;
                    this._syncButtons();
                }
            };
            window.speechSynthesis.speak(u);
        },

        toggle(owner, text) {
            if (!('speechSynthesis' in window)) {
                if (window.showToast) showToast('当前浏览器不支持语音朗读', 'warning');
                return;
            }

            // If this same owner is currently playing -> PAUSE
            if (this.activeOwner === owner && this.state === 'playing') {
                this.pause();
                return;
            }

            // If this same owner is currently paused -> RESUME
            if (this.activeOwner === owner && this.state === 'paused') {
                this.resume();
                return;
            }

            // Otherwise start fresh playback
            const chunks = this._splitSentences(text);
            if (!chunks.length) return;
            this.stop(true);
            this.sessionToken += 1;
            const tok = this.sessionToken;
            this.activeOwner = owner;
            this.chunks = chunks;
            this.chunkIdx = 0;
            this.state = 'playing';
            this._syncButtons();
            this._speakNextChunk(tok);
            if (window.showToast) showToast('正在朗读英文故事（可随时暂停或停止）', 'info');
        },

        pause() {
            if (this.state !== 'playing') return;
            this.state = 'paused';
            this.sessionToken += 1;
            try {
                // Cancel active chunk cleanly so pausing works 100% reliably on Windows/Chrome/Safari;
                // resume() will continue seamlessly from the current sentence chunk!
                window.speechSynthesis.cancel();
            } catch (e) {}
            this._syncButtons();
            if (window.showToast) showToast('已暂停朗读', 'info');
        },

        resume() {
            if (this.state !== 'paused' || !this.chunks.length) return;
            this.state = 'playing';
            this.sessionToken += 1;
            const tok = this.sessionToken;
            this._syncButtons();
            this._speakNextChunk(tok);
            if (window.showToast) showToast('继续朗读...', 'info');
        },

        stop(silent = false) {
            const wasActive = this.state !== 'idle';
            this.sessionToken += 1;
            this.state = 'idle';
            this.activeOwner = null;
            this.chunks = [];
            this.chunkIdx = 0;
            if ('speechSynthesis' in window) {
                try { window.speechSynthesis.cancel(); } catch (e) {}
            }
            this._syncButtons();
            if (!silent && wasActive && window.showToast) {
                showToast('已停止朗读', 'info');
            }
        }
    };

    window.addEventListener('beforeunload', () => StorySpeech.stop(true));
    window.StorySpeech = StorySpeech;
})();
