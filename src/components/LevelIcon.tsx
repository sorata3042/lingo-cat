/// <reference types="next/image-types/global" />
// Next's next-env.d.ts is gitignored, so without this CI's tsc can't type the SVG imports.
import Image, { type StaticImageData } from 'next/image';

import airplane from '@/assets/fluent-emoji/airplane.svg';
import anchor from '@/assets/fluent-emoji/anchor.svg';
import artistPalette from '@/assets/fluent-emoji/artist-palette.svg';
import automobile from '@/assets/fluent-emoji/automobile.svg';
import backpack from '@/assets/fluent-emoji/backpack.svg';
import baseball from '@/assets/fluent-emoji/baseball.svg';
import beerMug from '@/assets/fluent-emoji/beer-mug.svg';
import bentoBox from '@/assets/fluent-emoji/bento-box.svg';
import bicycle from '@/assets/fluent-emoji/bicycle.svg';
import books from '@/assets/fluent-emoji/books.svg';
import briefcase from '@/assets/fluent-emoji/briefcase.svg';
import broom from '@/assets/fluent-emoji/broom.svg';
import bus from '@/assets/fluent-emoji/bus.svg';
import bustsInSilhouette from '@/assets/fluent-emoji/busts-in-silhouette.svg';
import calendar from '@/assets/fluent-emoji/calendar.svg';
import cheeseWedge from '@/assets/fluent-emoji/cheese-wedge.svg';
import cherryBlossom from '@/assets/fluent-emoji/cherry-blossom.svg';
import cityscape from '@/assets/fluent-emoji/cityscape.svg';
import collision from '@/assets/fluent-emoji/collision.svg';
import compass from '@/assets/fluent-emoji/compass.svg';
import couchAndLamp from '@/assets/fluent-emoji/couch-and-lamp.svg';
import counterclockwiseArrowsButton from '@/assets/fluent-emoji/counterclockwise-arrows-button.svg';
import crescentMoon from '@/assets/fluent-emoji/crescent-moon.svg';
import crossedFingers from '@/assets/fluent-emoji/crossed-fingers.svg';
import cryingCat from '@/assets/fluent-emoji/crying-cat.svg';
import door from '@/assets/fluent-emoji/door.svg';
import elephant from '@/assets/fluent-emoji/elephant.svg';
import evergreenTree from '@/assets/fluent-emoji/evergreen-tree.svg';
import ewe from '@/assets/fluent-emoji/ewe.svg';
import factory from '@/assets/fluent-emoji/factory.svg';
import forkAndKnife from '@/assets/fluent-emoji/fork-and-knife.svg';
import fourLeafClover from '@/assets/fluent-emoji/four-leaf-clover.svg';
import frog from '@/assets/fluent-emoji/frog.svg';
import globeWithMeridians from '@/assets/fluent-emoji/globe-with-meridians.svg';
import graduationCap from '@/assets/fluent-emoji/graduation-cap.svg';
import grinningCat from '@/assets/fluent-emoji/grinning-cat.svg';
import guitar from '@/assets/fluent-emoji/guitar.svg';
import handshake from '@/assets/fluent-emoji/handshake.svg';
import hotBeverage from '@/assets/fluent-emoji/hot-beverage.svg';
import hourglassDone from '@/assets/fluent-emoji/hourglass-done.svg';
import house from '@/assets/fluent-emoji/house.svg';
import houseWithGarden from '@/assets/fluent-emoji/house-with-garden.svg';
import inputNumbers from '@/assets/fluent-emoji/input-numbers.svg';
import key from '@/assets/fluent-emoji/key.svg';
import kimono from '@/assets/fluent-emoji/kimono.svg';
import lightBulb from '@/assets/fluent-emoji/light-bulb.svg';
import luggage from '@/assets/fluent-emoji/luggage.svg';
import magnifyingGlassTiltedLeft from '@/assets/fluent-emoji/magnifying-glass-tilted-left.svg';
import meatOnBone from '@/assets/fluent-emoji/meat-on-bone.svg';
import memo from '@/assets/fluent-emoji/memo.svg';
import milkyWay from '@/assets/fluent-emoji/milky-way.svg';
import moneyBag from '@/assets/fluent-emoji/money-bag.svg';
import musicalNote from '@/assets/fluent-emoji/musical-note.svg';
import nationalPark from '@/assets/fluent-emoji/national-park.svg';
import necktie from '@/assets/fluent-emoji/necktie.svg';
import newspaper from '@/assets/fluent-emoji/newspaper.svg';
import officeBuilding from '@/assets/fluent-emoji/office-building.svg';
import packageIcon from '@/assets/fluent-emoji/package.svg';
import pawPrints from '@/assets/fluent-emoji/paw-prints.svg';
import pill from '@/assets/fluent-emoji/pill.svg';
import raisedHand from '@/assets/fluent-emoji/raised-hand.svg';
import redApple from '@/assets/fluent-emoji/red-apple.svg';
import redHeart from '@/assets/fluent-emoji/red-heart.svg';
import runningShoe from '@/assets/fluent-emoji/running-shoe.svg';
import school from '@/assets/fluent-emoji/school.svg';
import scissors from '@/assets/fluent-emoji/scissors.svg';
import shoppingBags from '@/assets/fluent-emoji/shopping-bags.svg';
import shortcake from '@/assets/fluent-emoji/shortcake.svg';
import shower from '@/assets/fluent-emoji/shower.svg';
import sleepingFace from '@/assets/fluent-emoji/sleeping-face.svg';
import soap from '@/assets/fluent-emoji/soap.svg';
import soccerBall from '@/assets/fluent-emoji/soccer-ball.svg';
import softIceCream from '@/assets/fluent-emoji/soft-ice-cream.svg';
import sparkles from '@/assets/fluent-emoji/sparkles.svg';
import speechBalloon from '@/assets/fluent-emoji/speech-balloon.svg';
import steamingBowl from '@/assets/fluent-emoji/steaming-bowl.svg';
import straightRuler from '@/assets/fluent-emoji/straight-ruler.svg';
import sun from '@/assets/fluent-emoji/sun.svg';
import sushi from '@/assets/fluent-emoji/sushi.svg';
import television from '@/assets/fluent-emoji/television.svg';
import testTube from '@/assets/fluent-emoji/test-tube.svg';
import thinkingFace from '@/assets/fluent-emoji/thinking-face.svg';
import thumbsUp from '@/assets/fluent-emoji/thumbs-up.svg';
import ticket from '@/assets/fluent-emoji/ticket.svg';
import verticalTrafficLight from '@/assets/fluent-emoji/vertical-traffic-light.svg';
import wavingHand from '@/assets/fluent-emoji/waving-hand.svg';
import wedding from '@/assets/fluent-emoji/wedding.svg';
import wrappedGift from '@/assets/fluent-emoji/wrapped-gift.svg';
import chequeredFlag from '@/assets/path-art/chequered-flag.svg';
import locked from '@/assets/path-art/locked.svg';
import trophy from '@/assets/path-art/trophy.svg';
import type { LevelIcon as LevelIconName } from '@/data/levelIcons';

type PathArt = LevelIconName | 'chequered-flag' | 'locked' | 'trophy';

const ICONS: Record<PathArt, StaticImageData> = {
    'chequered-flag': chequeredFlag,
    locked,
    trophy,
    'waving-hand': wavingHand,
    luggage,
    'hot-beverage': hotBeverage,
    'paw-prints': pawPrints,
    sushi: sushi,
    backpack: backpack,
    school: school,
    cityscape: cityscape,
    newspaper: newspaper,
    'evergreen-tree': evergreenTree,
    'raised-hand': raisedHand,
    calendar: calendar,
    'input-numbers': inputNumbers,
    'money-bag': moneyBag,
    'busts-in-silhouette': bustsInSilhouette,
    briefcase,
    airplane,
    'magnifying-glass-tilted-left': magnifyingGlassTiltedLeft,
    'red-apple': redApple,
    shortcake,
    necktie,
    memo,
    house,
    bus,
    'fork-and-knife': forkAndKnife,
    'straight-ruler': straightRuler,
    'thumbs-up': thumbsUp,
    sparkles,
    'hourglass-done': hourglassDone,
    'bento-box': bentoBox,
    'steaming-bowl': steamingBowl,
    'cheese-wedge': cheeseWedge,
    'beer-mug': beerMug,
    'shopping-bags': shoppingBags,
    'speech-balloon': speechBalloon,
    'musical-note': musicalNote,
    'soccer-ball': soccerBall,
    'crescent-moon': crescentMoon,
    bicycle,
    'national-park': nationalPark,
    'cherry-blossom': cherryBlossom,
    'counterclockwise-arrows-button': counterclockwiseArrowsButton,
    'thinking-face': thinkingFace,
    'couch-and-lamp': couchAndLamp,
    package: packageIcon,
    frog,
    compass,
    'house-with-garden': houseWithGarden,
    elephant,
    'artist-palette': artistPalette,
    'red-heart': redHeart,
    'soft-ice-cream': softIceCream,
    guitar,
    'running-shoe': runningShoe,
    key,
    'light-bulb': lightBulb,
    soap,
    handshake,
    pill,
    'graduation-cap': graduationCap,
    'meat-on-bone': meatOnBone,
    kimono,
    'office-building': officeBuilding,
    'globe-with-meridians': globeWithMeridians,
    broom,
    'vertical-traffic-light': verticalTrafficLight,
    ewe,
    'milky-way': milkyWay,
    sun,
    'crying-cat': cryingCat,
    scissors,
    door,
    'grinning-cat': grinningCat,
    anchor,
    'sleeping-face': sleepingFace,
    wedding,
    books,
    ticket,
    'four-leaf-clover': fourLeafClover,
    baseball,
    automobile,
    factory,
    collision,
    'test-tube': testTube,
    shower,
    'wrapped-gift': wrappedGift,
    'crossed-fingers': crossedFingers,
    television,
};

export function LevelIcon({ icon, className }: { icon: PathArt; className?: string }) {
    return <Image src={ICONS[icon]} alt="" width={32} height={32} className={className} />;
}
