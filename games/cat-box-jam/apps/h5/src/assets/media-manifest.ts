import type { LoungeCatId } from '@cat-box-jam/core';
import bgmCatCafeUrl from '../../../../assets/media/bgm_cat_cafe.mp3';
import meowHappy1Url from '../../../../assets/media/meow_happy_1.mp3';
import meowHappy2Url from '../../../../assets/media/meow_happy_2.mp3';
import sfxPetFurBrushUrl from '../../../../assets/media/sfx_pet_fur_brush.mp3';
import sfxPetPurrLoopUrl from '../../../../assets/media/sfx_pet_purr_loop.mp3';
import sfxPetTrillUrl from '../../../../assets/media/sfx_pet_trill.mp3';
import sfxPetMeowBlissUrl from '../../../../assets/media/sfx_pet_meow_bliss.mp3';
import sfxPetNuzzleUrl from '../../../../assets/media/sfx_pet_nuzzle.mp3';
import sfxCatHopUrl from '../../../../assets/media/sfx_cat_hop.mp3';
import sfxCatBumpGrumpUrl from '../../../../assets/media/sfx_cat_bump_grump.mp3';
import sfxSealTapeUrl from '../../../../assets/media/sfx_seal_tape.mp3';
import sfxSealBagUrl from '../../../../assets/media/sfx_seal_bag.mp3';
import sfxSealAirfryerUrl from '../../../../assets/media/sfx_seal_airfryer.mp3';
import sfxSealKeyboardUrl from '../../../../assets/media/sfx_seal_keyboard.mp3';
import sfxReceiptPrinterUrl from '../../../../assets/media/sfx_receipt_printer.mp3';
import sfxVictoryChimeUrl from '../../../../assets/media/sfx_victory_chime.mp3';
import petBgLinenUrl from '../../../../assets/media/pet_bg_linen.webp';
import petHandKnitUrl from '../../../../assets/media/pet_hand_knit.webp';
import petCatOrangeUrl from '../../../../assets/media/pet_cat_orange.webp';
import petCatCowUrl from '../../../../assets/media/pet_cat_cow.webp';
import petCatVoidUrl from '../../../../assets/media/pet_cat_void.webp';
import petCatCalicoUrl from '../../../../assets/media/pet_cat_calico.webp';
import petCatSiameseUrl from '../../../../assets/media/pet_cat_siamese.webp';
import petCatRagdollUrl from '../../../../assets/media/pet_cat_ragdoll.webp';
import petCatLuckyKoiUrl from '../../../../assets/media/pet_cat_lucky_koi.webp';

export const AUDIO_MEDIA_URLS = {
  bgmCatCafe: bgmCatCafeUrl,
  meows: [meowHappy1Url, meowHappy2Url, sfxPetMeowBlissUrl] as readonly string[],
  sfx: {
    petFurBrush: sfxPetFurBrushUrl,
    petPurrLoop: sfxPetPurrLoopUrl,
    petTrill: sfxPetTrillUrl,
    petMeowBliss: sfxPetMeowBlissUrl,
    petNuzzle: sfxPetNuzzleUrl,
    catHop: sfxCatHopUrl,
    catBumpGrump: sfxCatBumpGrumpUrl,
    sealTape: sfxSealTapeUrl,
    sealBag: sfxSealBagUrl,
    sealAirfryer: sfxSealAirfryerUrl,
    sealKeyboard: sfxSealKeyboardUrl,
    receiptPrinter: sfxReceiptPrinterUrl,
    victoryChime: sfxVictoryChimeUrl,
  },
} as const;

export const PET_ART_MEDIA_URLS: {
  readonly bg: string;
  readonly hand: string;
  readonly cats: Partial<Record<LoungeCatId, string>>;
} = {
  bg: petBgLinenUrl,
  hand: petHandKnitUrl,
  cats: {
    orange_tabby: petCatOrangeUrl,
    cow_cat: petCatCowUrl,
    void_cat: petCatVoidUrl,
    calico_cat: petCatCalicoUrl,
    siamese_cat: petCatSiameseUrl,
    ragdoll_cat: petCatRagdollUrl,
    lucky_koi: petCatLuckyKoiUrl,
  },
} as const;
