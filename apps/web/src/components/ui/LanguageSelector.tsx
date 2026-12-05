import {
  useLanguage,
  type Language,
} from "../../i18n/language";

export default function LanguageSelector() {
  const { language, setLanguage, t } = useLanguage();

  return (
    <div className="sd-auth-language">
      <label htmlFor="auth-language">
        {t("language")}
      </label>

      <select
        id="auth-language"
        value={language}
        onChange={(event) =>
          setLanguage(event.target.value as Language)
        }
      >
        <option value="en">English</option>
        <option value="te">
          {"\u0C24\u0C46\u0C32\u0C41\u0C17\u0C41"}
        </option>
        <option value="hi">
          {"\u0939\u093F\u0928\u094D\u0926\u0940"}
        </option>
      </select>
    </div>
  );
}
