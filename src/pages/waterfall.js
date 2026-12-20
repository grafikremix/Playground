import { boot } from '../boot.js'
import { mount } from '../specimens/waterfall.js'
import { mount as mountOriginal } from '../specimens/waterfall.original.js'

boot('waterfall', { edit: mount, original: mountOriginal })
