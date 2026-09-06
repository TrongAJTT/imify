import "i18next";

import type about from "./locales/en/about.json";
import type backgroundRemover from "./locales/en/backgroundRemover.json";
import type collageMaker from "./locales/en/collageMaker.json";
import type common from "./locales/en/common.json";
import type devMode from "./locales/en/devMode.json";
import type diffchecker from "./locales/en/diffchecker.json";
import type filling from "./locales/en/filling.json";
import type homepage from "./locales/en/homepage.json";
import type inspector from "./locales/en/inspector.json";
import type pattern from "./locales/en/pattern.json";
import type pdfStudio from "./locales/en/pdfStudio.json";
import type processor from "./locales/en/processor.json";
import type qrGenerator from "./locales/en/qrGenerator.json";
import type qrReader from "./locales/en/qrReader.json";
import type settings from "./locales/en/settings.json";
import type splicing from "./locales/en/splicing.json";
import type splitter from "./locales/en/splitter.json";
import type upscaler from "./locales/en/upscaler.json";
import type workspace from "./locales/en/workspace.json";

export interface I18nResources {
  about: typeof about;
  backgroundRemover: typeof backgroundRemover;
  collageMaker: typeof collageMaker;
  common: typeof common;
  devMode: typeof devMode;
  diffchecker: typeof diffchecker;
  filling: typeof filling;
  homepage: typeof homepage;
  inspector: typeof inspector;
  pattern: typeof pattern;
  pdfStudio: typeof pdfStudio;
  processor: typeof processor;
  qrGenerator: typeof qrGenerator;
  qrReader: typeof qrReader;
  settings: typeof settings;
  splicing: typeof splicing;
  splitter: typeof splitter;
  upscaler: typeof upscaler;
  workspace: typeof workspace;
}

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: I18nResources;
  }
}
