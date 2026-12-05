import static org.junit.jupiter.api.Assertions.*;

import java.nio.file.Path;
import java.time.Duration;
import java.time.LocalDate;
import java.time.format.TextStyle;
import java.util.List;
import java.util.Locale;
import java.util.Set;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.openqa.selenium.Alert;
import org.openqa.selenium.By;
import org.openqa.selenium.Dimension;
import org.openqa.selenium.PageLoadStrategy;
import org.openqa.selenium.WebDriver;
import org.openqa.selenium.WebElement;
import org.openqa.selenium.chrome.ChromeDriver;
import org.openqa.selenium.chrome.ChromeOptions;
import org.openqa.selenium.support.Color;
import org.openqa.selenium.support.ui.ExpectedConditions;
import org.openqa.selenium.support.ui.WebDriverWait;

class Lab3Test {
    private static final String DEMO = "https://the-internet.herokuapp.com";
    private static final Locale RUSSIAN = Locale.forLanguageTag("ru-RU");
    private WebDriver driver;
    private WebDriverWait wait;

    @BeforeEach
    void openChrome() {
        var options = new ChromeOptions();
        options.setPageLoadStrategy(PageLoadStrategy.EAGER);
        options.addArguments("--window-size=1440,1000");
        if (Boolean.getBoolean("headless")) {
            options.addArguments("--headless");
        }
        String binary = System.getenv("CHROME_BINARY");
        if (binary != null && !binary.isBlank()) {
            options.setBinary(binary);
        }
        String proxy = System.getenv("CHROME_PROXY");
        if (proxy != null && !proxy.isBlank()) {
            options.addArguments("--proxy-server=" + proxy);
        }
        if ("1".equals(System.getenv("CHROME_NO_SANDBOX"))) {
            options.addArguments("--no-sandbox");
        }
        if ("1".equals(System.getenv("CHROME_ACCEPT_INSECURE"))) {
            options.setAcceptInsecureCerts(true);
        }
        driver = new ChromeDriver(options);
        driver.manage().timeouts().pageLoadTimeout(Duration.ofSeconds(45));
        wait = new WebDriverWait(driver, Duration.ofSeconds(20));
    }

    @AfterEach
    void closeChrome() {
        if (driver != null) {
            driver.quit();
        }
    }

    private WebElement visible(By locator) {
        return wait.until(ExpectedConditions.visibilityOfElementLocated(locator));
    }

    private void expectText(By locator, String expected) {
        wait.until(ExpectedConditions.refreshed(browser -> {
            for (WebElement element : browser.findElements(locator)) {
                if (element.isDisplayed() && element.getText().equals(expected)) {
                    return true;
                }
            }
            return false;
        }));
    }

    private String switchToNewTab(WebElement link) {
        String original = driver.getWindowHandle();
        Set<String> existing = driver.getWindowHandles();
        link.click();
        String newTab = wait.until(browser -> browser.getWindowHandles().stream()
                .filter(handle -> !existing.contains(handle)).findFirst().orElse(null));
        driver.switchTo().window(newTab);
        return original;
    }

    @Test
    void todoList() {
        driver.get(Path.of("sample-to-do-app.html").toAbsolutePath().toUri().toString());
        expectText(By.tagName("h1"), "Sample To-Do App");
        By status = By.cssSelector("header p span[ng-if]");
        By items = By.cssSelector(".todo-item");
        expectText(status, "You have 5 of 5 tasks remaining.");
        List<WebElement> original = driver.findElements(items);
        assertEquals(5, original.size());
        for (int i = 0; i < original.size(); i++) {
            checkTodo(original.get(i));
            int remaining = original.size() - i - 1;
            if (remaining > 0) {
                expectText(status, "You have " + remaining + " of 5 tasks remaining.");
            }
        }
        expectCompleted(status);

        String task = "Prepare Selenium demo";
        visible(By.id("sampletodotext")).sendKeys(task);
        visible(By.id("addbutton")).click();
        expectText(status, "You have 1 of 6 tasks remaining.");
        List<WebElement> updated = driver.findElements(items);
        assertEquals(6, updated.size());
        WebElement label = updated.get(5).findElement(By.tagName("span"));
        assertEquals(task, wait.until(ExpectedConditions.visibilityOf(label)).getText());
        checkTodo(updated.get(5));
        expectCompleted(status);
    }

    private void checkTodo(WebElement item) {
        WebElement checkbox = item.findElement(By.cssSelector("input[type=checkbox]"));
        WebElement label = item.findElement(By.tagName("span"));
        assertFalse(checkbox.isSelected());
        assertFalse(label.getCssValue("text-decoration-line").contains("line-through"));
        checkbox.click();
        assertTrue(checkbox.isSelected());
        assertTrue(label.getCssValue("text-decoration-line").contains("line-through"));
    }

    private void expectCompleted(By status) {
        expectText(status, "All tasks completed! Great work!");
        var color = Color.fromString(visible(status).getCssValue("color")).getColor();
        assertTrue(color.getGreen() > color.getRed() && color.getGreen() > color.getBlue(),
                "Сообщение должно быть зелёным");
    }

    private String logIn(String password) {
        driver.get(DEMO + "/login");
        visible(By.id("username")).sendKeys("tomsmith");
        visible(By.id("password")).sendKeys(password);
        visible(By.cssSelector("button[type=submit]")).click();
        return visible(By.id("flash")).getText().replaceFirst("\\s*×\\s*$", "").trim();
    }

    @Test
    void validLogin() {
        assertEquals("You logged into a secure area!", logIn("SuperSecretPassword!"));
    }

    @Test
    void invalidLogin() {
        assertEquals("Your password is invalid!", logIn("incorrect-demo-password"));
    }

    @Test
    void switchTabs() {
        driver.get(DEMO + "/windows");
        String original = switchToNewTab(visible(By.linkText("Click Here")));
        expectText(By.tagName("h3"), "New Window");
        driver.close();
        driver.switchTo().window(original);
        expectText(By.tagName("h3"), "Opening a new window");
    }

    private Alert openDialog(String button) {
        visible(By.xpath("//button[normalize-space(.)='" + button + "']")).click();
        return wait.until(ExpectedConditions.alertIsPresent());
    }

    @Test
    void dialogs() {
        driver.get(DEMO + "/javascript_alerts");
        By result = By.id("result");
        openDialog("Click for JS Alert").accept();
        expectText(result, "You successfully clicked an alert");
        openDialog("Click for JS Confirm").accept();
        expectText(result, "You clicked: Ok");
        Alert prompt = openDialog("Click for JS Prompt");
        prompt.sendKeys("Selenium");
        prompt.accept();
        expectText(result, "You entered: Selenium");
    }

    @Test
    void dynamicLoading() {
        driver.get(DEMO + "/dynamic_loading");
        visible(By.cssSelector("a[href='/dynamic_loading/2']")).click();
        visible(By.cssSelector("#start button")).click();
        expectText(By.cssSelector("#finish h4"), "Hello World!");
    }

    @Test
    void schedule() {
        String group = "251-672";
        driver.manage().window().setSize(new Dimension(900, 1000));
        driver.get("https://mospolytech.ru/");
        visible(By.cssSelector("button.hamburger")).click();
        visible(By.cssSelector(".main-nav li:has(> a[title='Обучающимся']) > .main-nav__submenu-toggle")).click();
        visible(By.cssSelector("a[title='Расписания']")).click();
        By classes = By.xpath("//li[contains(@class,'entry-step')][.//*[normalize-space(.)='Расписание занятий']]"
                + "//a[normalize-space(.)='Смотрите на сайте']");
        switchToNewTab(visible(classes));
        wait.until(ExpectedConditions.urlMatches("^https://rasp\\.dmami\\.ru/"));

        visible(By.cssSelector("input.groups:not(.input-dpo)")).sendKeys(group);
        By results = By.cssSelector(".found-groups .group");
        expectText(results, group);
        List<WebElement> groups = driver.findElements(results);
        assertEquals(1, groups.size(), "Поиск должен показывать только выбранную группу");
        groups.get(0).click();
        wait.until(ExpectedConditions.titleIs("Расписание " + group));

        WebElement today = visible(By.cssSelector(".schedule .schedule-day_today"));
        By heading = By.cssSelector(".schedule-day__title");
        WebElement title = today.findElement(heading);
        String expectedDay = LocalDate.now().getDayOfWeek().getDisplayName(TextStyle.FULL, RUSSIAN);
        assertEquals(expectedDay.toLowerCase(RUSSIAN), title.getText().trim().toLowerCase(RUSSIAN));

        WebElement other = visible(By.cssSelector(".schedule .schedule-day:not(.schedule-day_today)"));
        assertNotEquals(dayColors(other, other.findElement(heading)), dayColors(today, title),
                "Текущий день должен отличаться цветом");
    }

    private List<String> dayColors(WebElement day, WebElement title) {
        return List.of(day.getCssValue("background-color"),
                title.getCssValue("background-color"), title.getCssValue("color"));
    }

    @Test
    void addProduct() {
        driver.get("https://www.demoblaze.com/");
        visible(By.cssSelector("#tbodyid .card-title a"));
        visible(By.linkText("Laptops")).click();
        By macbook = By.linkText("MacBook air");
        WebElement fromCategory = visible(macbook);
        visible(By.id("next2")).click();
        wait.until(ExpectedConditions.stalenessOf(fromCategory));

        WebElement product = visible(macbook);
        WebElement card = product.findElement(By.xpath("./ancestor::div[contains(@class,'card-block')][1]"));
        assertEquals("$700", card.findElement(By.tagName("h5")).getText());
        product.click();
        expectText(By.cssSelector(".name"), "MacBook air");
        assertTrue(visible(By.cssSelector(".price-container")).getText().matches("(?s)^\\$700(?:\\s.*)?$"));
        visible(By.linkText("Add to cart")).click();
        Alert message = wait.until(ExpectedConditions.alertIsPresent());
        assertEquals("Product added", message.getText().trim());
        message.accept();
    }
}
