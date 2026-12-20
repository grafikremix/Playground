import { boot } from '../boot.js'
import { mount } from '../specimens/isometric.js'
import { mount as mountOriginal } from '../specimens/isometric.original.js'

boot('isometric', { edit: mount, original: mountOriginal })
