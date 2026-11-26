// Copyright (c) 2016-present Mattermost, Inc. All Rights Reserved.
// See LICENSE.txt for license information.

import bg from './bg.json';
import cs from './cs.json';
import da from './da.json';
import de from './de.json';
import en from './en.json';
import enAU from './en_AU.json';
import es from './es.json';
import fa from './fa.json';
import fi from './fi.json';
import fr from './fr.json';
import hr from './hr.json';
import hu from './hu.json';
import it from './it.json';
import ja from './ja.json';
import ko from './ko.json';
import type {LanguageInfo} from './languages';
import {languageInfo} from './languages';
import lt from './lt.json';
import nbNO from './nb_NO.json';
import nl from './nl.json';
import pl from './pl.json';
import ptBR from './pt-BR.json';
import pt from './pt.json';
import ro from './ro.json';
import ru from './ru.json';
import sv from './sv.json';
import tr from './tr.json';
import uk from './uk.json';
import vi from './vi.json';
import zhCN from './zh-CN.json';
import zhTW from './zh-TW.json';

export type Language = LanguageInfo & {
    url: Record<string, string>;
};

const catalogs: Record<string, Record<string, string>> = {
    bg,
    cs,
    da,
    de,
    en,
    'en-AU': enAU,
    es,
    fa,
    fi,
    fr,
    hr,
    hu,
    it,
    ja,
    ko,
    lt,
    'nb-NO': nbNO,
    nl,
    pl,
    pt,
    'pt-BR': ptBR,
    ro,
    ru,
    sv,
    tr,
    uk,
    vi,
    'zh-CN': zhCN,
    'zh-TW': zhTW,
};

export const languages: Record<string, Language> = Object.fromEntries(
    Object.values(languageInfo).map((info) => [info.value, {...info, url: catalogs[info.value]}]),
);
