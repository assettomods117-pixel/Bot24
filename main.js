const mineflayer = require('mineflayer');
const { pathfinder, Movements, goals } = require('mineflayer-pathfinder');
const vec3 = require('vec3');

const BED_TIME = 12000;
let following = false;
let targetPlayer = null;

const bot = mineflayer.createBot({
    username: "maquinadefarm",
    host: "calof.jogar.io",
    version: false,
    checkTimeoutInterval: 300000,
});
let mcData;

bot.loadPlugin(pathfinder);

bot.on('kicked', (reason) => console.log('Kicked:', reason));
bot.on('error', (err) => console.log('Error:', err.message));
bot.on('end', () => console.log('Bot desconectado.'));

bot.once('spawn', async () => {
    mcData = require('minecraft-data')(bot.version);

    const movements = new Movements(bot, mcData);
    movements.canDig = true;
    bot.pathfinder.setMovements(movements);
    console.log("Bot spawnado - iniciando setup automático");
        // --- ADICIONE ESTE BLOCO AQUI ---
    setTimeout(() => {
        bot.chat("/register moises123 moises123");
        console.log("Bot registrado - editsrk");
    }, 5000); // 5000 milissegundos = 5 segundos

    setTimeout(() => {
        bot.chat("/login moises123");
        console.log("Bot logado");
    }, 10000); // 10000 milissegundos = 10 segundos
    // --------------------------------
    bot.chat("Ola sou apenas um bot 24/7 que colho a plantação do PackagedPlayer haha");
    await autoSetupAndFarm();
});

// ===================== COMANDOS =====================
bot.on('chat', (username, message) => {
    if (username === bot.username) return;
    const msg = message.toLowerCase().trim();

    if (msg === 'seguir') {
        targetPlayer = bot.players[username]?.entity;
        if (targetPlayer) {
            following = true;
            bot.chat(`Seguindo ${username}`);
        }
    }

    if (msg === 'stop') {
        following = false;
        bot.pathfinder.setGoal(null);
        bot.chat("Parando de seguir.");
    }
});

// ===================== FUNÇÕES =====================
function hasItem(name) {
    return bot.inventory.count(mcData.itemsByName[name]?.id || 0) > 0;
}

async function safeEquip(name) {
    const item = bot.inventory.items().find(i => i.name === name);
    if (!item) return false;
    try {
        await bot.equip(item, 'hand');
        return true;
    } catch (e) { return false; }
}

async function goTo(position, range = 2) {
    try {
        bot.pathfinder.setGoal(new goals.GoalNear(position.x, position.y, position.z, range));
        let ticks = 0;
        while (bot.entity.position.distanceTo(position) > range + 1.5 && ticks < 60) {
            await bot.waitForTicks(5);
            ticks++;
        }
        bot.pathfinder.setGoal(null);
    } catch (e) {}
}

// ===================== PEGAR ITENS DROPADOS =====================
async function pickupNearbyItems() {
    const items = Object.values(bot.entities).filter(e => 
        e.name === 'item' && bot.entity.position.distanceTo(e.position) <= 8
    );

    for (const item of items) {
        try {
            await goTo(item.position, 1);
            await bot.waitForTicks(7);
        } catch (e) {}
    }
}

// ===================== DEPOSITAR > 32 TRIGO (SÓ FALA AQUI) =====================
async function depositIfTooMuchWheat() {
    const wheatCount = bot.inventory.count(mcData.itemsByName.wheat?.id || 0);
    if (wheatCount <= 32) return;

    const chest = bot.findBlock({ matching: b => b.name === 'chest', maxDistance: 40 });
    if (!chest) return;

    await goTo(chest.position, 2);

    try {
        const window = await bot.openChest(chest);
        let deposited = 0;
        for (const slot of bot.inventory.slots) {
            if (slot && slot.name === 'wheat') {
                await window.deposit(slot.type, null, slot.count);
                deposited += slot.count;
            }
        }
        window.close();
        bot.chat(`Guardei ${deposited} trigo no baú.`);
    } catch (e) {}
}

// ===================== DORMIR =====================
async function sleepInBed() {
    const bed = bot.findBlock({ matching: bot.isABed, maxDistance: 32 });
    if (!bed) return;
    await goTo(bed.position, 2);
    try { await bot.sleep(bed); } catch (e) {}
}

// ===================== LOOP PRINCIPAL =====================
async function mainLoop() {
    while (true) {
        try {
            if (following) {
                if (targetPlayer) bot.pathfinder.setGoal(new goals.GoalFollow(targetPlayer, 3), true);
            } else {
                await pickupNearbyItems();           // Prioridade alta
                await depositIfTooMuchWheat();

                if (bot.time.timeOfDay > BED_TIME) {
                    await sleepInBed();
                }

                await harvestCrops();
                await fillFarmland();
            }

            await bot.waitForTicks(20);
        } catch (e) {
            await bot.waitForTicks(25);
        }
    }
}

async function harvestCrops() {
    const crop = bot.findBlock({
        matching: b => b.name === 'wheat' && b.metadata === 7,
        maxDistance: 60
    });
    if (!crop) return;

    await goTo(crop.position, 1.5);
    await bot.dig(crop);
    await bot.waitForTicks(8);
}

async function fillFarmland() {
    const farms = await bot.findBlocks({
        matching: b => b.name === "farmland",
        maxDistance: 50,
        count: 80
    });

    for (const pos of farms) {
        const top = bot.blockAt(pos.offset(0,1,0));
        if (top.name === 'air' || top.name === 'cave_air') {
            await goTo(pos, 2);
            if (!hasItem('wheat_seeds')) await getSeeds();
            await safeEquip('wheat_seeds');
            await bot.activateBlock(bot.blockAt(pos), vec3(0,1,0)).catch(() => {});
            return;
        }
    }
}

// ===================== SETUP (silencioso) =====================
async function autoSetupAndFarm() {
    await getWood(4);
    await craftWoodenHoe();
    await getSeeds();
    await createBasicFarm();
    mainLoop();
}

async function getWood(amount = 4) {
    const logTypes = ['oak_log', 'birch_log', 'spruce_log', 'dark_oak_log', 'acacia_log', 'jungle_log'];
    let logsFound = 0;

    for (const logName of logTypes) {
        const logs = bot.findBlocks({
            matching: b => b.name === logName,
            maxDistance: 40,
            count: amount * 2
        });

        for (const pos of logs) {
            if (logsFound >= amount) break;
            const block = bot.blockAt(pos);
            if (!block) continue;
            await goTo(block.position.offset(0, 0, 0), 2);
            await bot.dig(block);
            await bot.waitForTicks(12);
            logsFound++;
        }
        if (logsFound >= amount) break;
    }
}

async function craftWoodenHoe() {
    if (hasItem('wooden_hoe')) return;
    await safeEquip('wooden_hoe');
}

async function getSeeds() {
    for (let i = 0; i < 8; i++) {
        const grass = bot.findBlock({
            matching: b => ['grass', 'tall_grass'].includes(b.name),
            maxDistance: 35
        });
        if (!grass) break;
        await goTo(grass.position, 1.5);
        await bot.dig(grass);
        await bot.waitForTicks(12);
        if (hasItem('wheat_seeds')) return;
    }
}

async function createBasicFarm() {
    const blocks = await bot.findBlocks({
        matching: b => ['grass_block', 'dirt'].includes(b.name),
        maxDistance: 25,
        count: 100
    });

    let farmPos = blocks.find(p => 
        bot.entity.position.distanceTo(p) >= 4 &&
        bot.blockAt(p.offset(0,1,0)).name === 'air' &&
        bot.blockAt(p.offset(0,2,0)).name === 'air'
    );

    if (!farmPos) return;

    await goTo(farmPos);
    await safeEquip('wooden_hoe');
    const dirt = bot.blockAt(farmPos);
    await bot.activateBlock(dirt, vec3(0,1,0)).catch(() => {});

    await bot.waitForTicks(8);

    await safeEquip('wheat_seeds');
    await bot.activateBlock(dirt, vec3(0,1,0)).catch(() => {});
}

console.log("Iniciando bot...");
