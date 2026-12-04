'use strict';

const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');
const { createServer } = require('node:http');
const { join } = require('node:path');
const { test } = require('node:test');
const { Browser, Builder, By, until } = require('selenium-webdriver');
const chrome = require('selenium-webdriver/chrome');

const internet = 'https://the-internet.herokuapp.com';
const waitMs = 15_000;

function scenario(name, run) {
    test(name, { timeout: 120_000 }, async (t) => {
        const options = new chrome.Options().addArguments('--window-size=1440,1000');
        options.setPageLoadStrategy('eager');
        if (process.env.HEADED !== '1') options.addArguments('--headless');
        if (process.env.CHROME_BINARY) options.setChromeBinaryPath(process.env.CHROME_BINARY);
        if (process.env.CHROME_NO_SANDBOX === '1') options.addArguments('--no-sandbox');
        if (process.env.CHROME_PROXY) options.addArguments('--proxy-server=' + process.env.CHROME_PROXY);
        if (process.env.CHROME_ACCEPT_INSECURE === '1') options.setAcceptInsecureCerts(true);

        const builder = new Builder().forBrowser(Browser.CHROME).setChromeOptions(options);
        if (process.env.CHROMEDRIVER) {
            builder.setChromeService(new chrome.ServiceBuilder(process.env.CHROMEDRIVER));
        }
        const driver = await builder.build();
        t.after(() => driver.quit());
        await driver.manage().setTimeouts({ pageLoad: 45_000 });
        await run(driver);
    });
}

async function visible(driver, locator) {
    return driver.wait(async () => {
        for (const element of await driver.findElements(locator)) {
            if (await element.isDisplayed()) return element;
        }
    }, waitMs, 'Не появился элемент ' + locator);
}

async function textIs(driver, locator, expected) {
    await driver.wait(async () => {
        for (const element of await driver.findElements(locator)) {
            if (await element.isDisplayed() && await element.getText() === expected) return true;
        }
    }, waitMs, 'Ожидался текст «' + expected + '» в ' + locator);
}

async function openNewTab(driver, link) {
    const original = await driver.getWindowHandle();
    const before = await driver.getAllWindowHandles();
    await link.click();
    const opened = await driver.wait(async () => {
        return (await driver.getAllWindowHandles()).find((handle) => !before.includes(handle));
    }, waitMs, 'Новая вкладка не открылась');
    await driver.switchTo().window(opened);
    return original;
}

async function openFixture(driver) {
    const page = await readFile(join(__dirname, 'sample-to-do-app.html'));
    const server = createServer((request, response) => {
        if (request.url !== '/sample-to-do-app.html') {
            response.writeHead(404).end();
            return;
        }
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page);
    });
    try {
        await new Promise((resolve, reject) => {
            server.once('error', reject);
            server.listen(0, '127.0.0.1', resolve);
        });
        await driver.get('http://127.0.0.1:' + server.address().port + '/sample-to-do-app.html');
    } finally {
        server.close();
    }
}

scenario('1. Список дел: выполнение пяти задач и добавление новой', async (driver) => {
    await openFixture(driver);
    await textIs(driver, By.css('h1'), 'Sample To-Do App');

    const status = By.css('header p span[ng-if]');
    const items = By.css('.todo-item');
    const complete = async () => {
        await textIs(driver, status, 'All tasks completed! Great work!');
        const color = await (await visible(driver, status)).getCssValue('color');
        const [red, green, blue] = color.match(/\d+/g).map(Number);
        assert.ok(green > red && green > blue, 'Текст должен быть зелёным: ' + color);
    };
    const checkItem = async (item, expected, message) => {
        const checkbox = await item.findElement(By.css('input[type="checkbox"]'));
        const label = await item.findElement(By.css('span'));
        assert.equal(await checkbox.isSelected(), false);
        assert.equal((await label.getCssValue('text-decoration-line')).includes('line-through'), false);
        if (expected) {
            await driver.wait(until.elementIsVisible(label), waitMs);
            assert.equal(await label.getText(), expected);
        }
        await checkbox.click();
        assert.equal(await checkbox.isSelected(), true);
        assert.equal((await label.getCssValue('text-decoration-line')).includes('line-through'), true);
        if (message) await textIs(driver, status, message);
        else await complete();
    };

    await textIs(driver, status, 'You have 5 of 5 tasks remaining.');
    const initialItems = await driver.findElements(items);
    assert.equal(initialItems.length, 5);
    for (let index = 0; index < initialItems.length; index += 1) {
        const remaining = initialItems.length - index - 1;
        await checkItem(initialItems[index], null, remaining && 'You have ' + remaining + ' of 5 tasks remaining.');
    }

    const newTask = 'Prepare Selenium demo';
    await (await visible(driver, By.id('sampletodotext'))).sendKeys(newTask);
    await (await visible(driver, By.id('addbutton'))).click();
    await textIs(driver, status, 'You have 1 of 6 tasks remaining.');
    const updatedItems = await driver.findElements(items);
    assert.equal(updatedItems.length, 6);
    await checkItem(updatedItems[5], newTask);
});

async function login(driver, username, password) {
    await driver.get(internet + '/login');
    await (await visible(driver, By.id('username'))).sendKeys(username);
    await (await visible(driver, By.id('password'))).sendKeys(password);
    await (await visible(driver, By.css('button[type="submit"]'))).click();
    return (await (await visible(driver, By.id('flash'))).getText()).replace(/\s*×\s*$/, '').trim();
}

scenario('2а. Авторизация с правильным паролем', async (driver) => {
    assert.equal(await login(driver, 'tomsmith', 'SuperSecretPassword!'), 'You logged into a secure area!');
});

scenario('2б. Авторизация с неправильным паролем', async (driver) => {
    assert.equal(await login(driver, 'tomsmith', 'incorrect-demo-password'), 'Your password is invalid!');
});

scenario('3. Переключение между вкладками', async (driver) => {
    await driver.get(internet + '/windows');
    const original = await openNewTab(driver, await visible(driver, By.linkText('Click Here')));
    await textIs(driver, By.css('h3'), 'New Window');
    await driver.close();
    await driver.switchTo().window(original);
    await textIs(driver, By.css('h3'), 'Opening a new window');
});

scenario('4. Диалоги Alert, Confirm и Prompt', async (driver) => {
    await driver.get(internet + '/javascript_alerts');
    const result = By.id('result');
    const open = async (label) => {
        await (await visible(driver, By.xpath('//button[normalize-space(.)="' + label + '"]'))).click();
        return driver.wait(until.alertIsPresent(), waitMs);
    };

    const alert = await open('Click for JS Alert');
    await alert.accept();
    await textIs(driver, result, 'You successfully clicked an alert');

    const confirm = await open('Click for JS Confirm');
    await confirm.accept();
    await textIs(driver, result, 'You clicked: Ok');

    const prompt = await open('Click for JS Prompt');
    await prompt.sendKeys('Selenium');
    await prompt.accept();
    await textIs(driver, result, 'You entered: Selenium');
});

scenario('5. Явное ожидание динамического текста', async (driver) => {
    await driver.get(internet + '/dynamic_loading');
    await (await visible(driver, By.css('a[href="/dynamic_loading/2"]'))).click();
    await (await visible(driver, By.css('#start button'))).click();
    await textIs(driver, By.css('#finish h4'), 'Hello World!');
});

scenario('6. Расписание Мосполитеха для группы 251-672', async (driver) => {
    const group = '251-672';
    await driver.manage().window().setRect({ width: 900, height: 1000 });
    await driver.get('https://mospolytech.ru/');
    const scheduleLink = By.css('a[title="Расписания"]');
    await (await visible(driver, By.css('button.hamburger'))).click();
    const submenu = By.css('.main-nav li:has(> a[title="Обучающимся"]) > .main-nav__submenu-toggle');
    await (await visible(driver, submenu)).click();
    await (await visible(driver, scheduleLink)).click();
    const classes = By.xpath('//li[contains(@class,"entry-step")][.//*[normalize-space(.)="Расписание занятий"]]//a[normalize-space(.)="Смотрите на сайте"]');
    await openNewTab(driver, await visible(driver, classes));
    await driver.wait(until.urlMatches(/^https:\/\/rasp\.dmami\.ru\//), waitMs);

    await (await visible(driver, By.css('input.groups:not(.input-dpo)'))).sendKeys(group);
    const results = By.css('.found-groups .group');
    await textIs(driver, results, group);
    const groups = await driver.findElements(results);
    assert.equal(groups.length, 1, 'Поиск должен показывать только выбранную группу');
    await groups[0].click();
    await driver.wait(until.titleIs('Расписание ' + group), waitMs);

    const todayName = await driver.executeScript(
        'return new Intl.DateTimeFormat("ru-RU", {weekday: "long"}).format(new Date());'
    );
    const today = await visible(driver, By.css('.schedule .schedule-day_today'));
    const title = await today.findElement(By.css('.schedule-day__title'));
    assert.equal((await title.getText()).trim().toLowerCase(), todayName);
    const other = await visible(driver, By.css('.schedule .schedule-day:not(.schedule-day_today)'));
    const otherTitle = await other.findElement(By.css('.schedule-day__title'));
    const colors = async (card, heading) => [
        await card.getCssValue('background-color'),
        await heading.getCssValue('background-color'),
        await heading.getCssValue('color')
    ];
    assert.notDeepEqual(await colors(today, title), await colors(other, otherTitle),
        'Текущий день должен отличаться цветом');
});

scenario('7. Добавление MacBook air в корзину Demoblaze', async (driver) => {
    await driver.get('https://www.demoblaze.com/');
    const products = By.css('#tbodyid .card-title a');
    await visible(driver, products);
    await (await visible(driver, By.linkText('Laptops'))).click();
    const macbook = By.linkText('MacBook air');
    const fromCategory = await visible(driver, macbook);
    await (await visible(driver, By.id('next2'))).click();
    await driver.wait(until.stalenessOf(fromCategory), waitMs, 'Кнопка Next не обновила список');

    const productLink = await visible(driver, macbook);
    const card = await productLink.findElement(By.xpath('./ancestor::div[contains(@class,"card-block")][1]'));
    assert.equal(await card.findElement(By.css('h5')).getText(), '$700');
    await productLink.click();
    await textIs(driver, By.css('.name'), 'MacBook air');
    assert.match(await (await visible(driver, By.css('.price-container'))).getText(), /^\$700(?:\s|$)/);

    await (await visible(driver, By.linkText('Add to cart'))).click();
    const message = await driver.wait(until.alertIsPresent(), waitMs);
    assert.equal((await message.getText()).trim(), 'Product added');
    await message.accept();
});
